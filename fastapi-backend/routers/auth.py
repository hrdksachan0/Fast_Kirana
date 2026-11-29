from fastapi import APIRouter, HTTPException, status, Depends, Header, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, and_, func, delete
import bcrypt
import re
from pydantic import BaseModel, EmailStr, Field
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any
import random
import os
import httpx
import uuid
import logging

from database import get_db
from models import User, Role
from utils.jwt import extract_user_from_token, is_token_expired, create_access_token

logger = logging.getLogger("auth")

router = APIRouter(prefix="/auth", tags=["auth"])



# ---------- Auth Dependencies ----------
# Defined here so other routers can import them from routers.auth

security = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request = None,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> Optional[Dict[str, Any]]:
    """Extract and validate current user from JWT token, NextAuth session cookie, or verified x-user-id header."""
    user = None

    # 1. Check Bearer Token
    if credentials and credentials.credentials:
        candidate = extract_user_from_token(credentials.credentials)
        if candidate and not is_token_expired(candidate):
            # Reject WebSocket single-purpose tickets from acting as REST credentials
            if candidate.get("scope") != "ws_ticket" and candidate.get("type") != "ws_ticket":
                user = candidate

    # 2. Check direct FastAPI token cookie or NextAuth Session Cookie
    if not user and request is not None:
        session_cookie = (
            request.cookies.get("fastapi_token") or
            request.cookies.get("__Secure-authjs.session-token") or
            request.cookies.get("__Secure-next-auth.session-token") or
            request.cookies.get("authjs.session-token") or
            request.cookies.get("next-auth.session-token") or
            request.cookies.get("__Host-authjs.session-token")
        )
        if not session_cookie:
            for k, v in request.cookies.items():
                if "session-token" in k:
                    session_cookie = v
                    break

        if session_cookie:
            candidate = extract_user_from_token(session_cookie)
            if candidate and not is_token_expired(candidate):
                if candidate.get("scope") != "ws_ticket" and candidate.get("type") != "ws_ticket":
                    user = candidate

    # If user was extracted from token or cookie, verify active status directly in database
    if user:
        user_id = user.get("id") or user.get("sub")
        if not user_id:
            return None
        try:
            stmt = select(User).where(User.id == user_id)
            res = await db.execute(stmt)
            db_user = res.scalars().first()

            if not db_user:
                # Dual-Token Bridge: Resolve existing public.users record via verified 10-digit phone
                raw_phone = str(user.get("phone") or "")
                digits10 = re.sub(r"\D", "", raw_phone)[-10:] if raw_phone else ""
                if len(digits10) == 10:
                    p_stmt = (
                        select(User)
                        .where(
                            User.deletedAt.is_(None),
                            or_(
                                User.phone == digits10,
                                User.phone == f"+91{digits10}",
                                User.phone == f"91{digits10}",
                            ),
                        )
                        .order_by(User.createdAt.asc())
                    )
                    db_user = (await db.execute(p_stmt)).scalars().first()

                    # Auto-provision brand-new Supabase Auth user if DB sync trigger hasn't fired yet
                    if not db_user:
                        try:
                            new_user = User(
                                id=str(user_id),
                                phone=f"+91{digits10}",
                                email=user.get("email"),
                                name=user.get("name"),
                                role=Role.USER,
                                isBlocked=False,
                            )
                            db.add(new_user)
                            await db.commit()
                            await db.refresh(new_user)
                            db_user = new_user
                        except Exception as prov_err:
                            await db.rollback()
                            logger.warning(f"Auto-provision fallback lookup after conflict: {prov_err}")
                            db_user = (await db.execute(p_stmt)).scalars().first()

            if not db_user:
                # Check if this token belongs directly to an active Vendor
                from models import Vendor
                v_stmt = select(Vendor).where(Vendor.id == user_id, Vendor.isActive.is_(True))
                v_res = await db.execute(v_stmt)
                db_vendor = v_res.scalars().first()
                if db_vendor:
                    return {
                        "id": db_vendor.id,
                        "sub": db_vendor.id,
                        "vendorId": db_vendor.id,
                        "assignedVendorId": db_vendor.id,
                        "name": db_vendor.name,
                        "phone": db_vendor.phone,
                        "email": db_vendor.email,
                        "role": "VENDOR",
                        "assignedStoreId": db_vendor.storeId,
                    }
                return None

            if db_user.isBlocked or db_user.deletedAt is not None:
                return None

            role_str = db_user.role.value if hasattr(db_user.role, "value") else str(db_user.role or "USER")

            # Admin Session & OTP Protection Guards:
            is_supabase_otp = user.get("aud") == "authenticated"
            is_store_ops_admin = (
                (db_user.email or "").lower().strip() == "hardiksachan26@gmail.com"
                or re.sub(r"\D", "", db_user.phone or "")[-10:] == "8112849854"
            )
            # 1) Shared Store Ops Admin (hardiksachan26@gmail.com / 8112849854) cannot authenticate via Supabase OTP
            if is_supabase_otp and is_store_ops_admin:
                logger.warning(f"[AUTH_REVOKED] Supabase OTP blocked for Store Ops Admin user_id={db_user.id}")
                return None
            # 2) For ADMIN / SUPER_ADMIN web/JWT sessions (excluding Supabase OTP tokens for personal owner phone),
            #    require pwdVer to match current passwordHash suffix so rotating an admin password force-logs-out stale sessions.
            if role_str.upper() in ("ADMIN", "SUPER_ADMIN") and db_user.passwordHash and not is_supabase_otp:
                expected_pwd_ver = str(db_user.passwordHash)[-10:]
                if user.get("pwdVer") != expected_pwd_ver:
                    logger.warning(f"[AUTH_REVOKED] Stale admin session rejected for user_id={db_user.id}")
                    return None

            user["id"] = db_user.id
            user["sub"] = db_user.id
            if db_user.name:
                user["name"] = db_user.name
            if db_user.email:
                user["email"] = db_user.email
            if db_user.phone:
                user["phone"] = db_user.phone
            user["role"] = role_str
            user["assignedStoreId"] = db_user.assignedStoreId
            user["assignedRestaurantId"] = db_user.assignedRestaurantId

            # Check if user is linked to an active Vendor
            from models import Vendor
            clean_p = re.sub(r"\D", "", db_user.phone or "")
            if len(clean_p) >= 10:
                last10 = clean_p[-10:]
                v_stmt = select(Vendor).where(
                    and_(
                        Vendor.isActive.is_(True),
                        or_(
                            Vendor.phone == last10,
                            Vendor.phone == f"+91{last10}",
                            Vendor.phone == f"91{last10}",
                            Vendor.phone.like(f"%{last10}%")
                        )
                    )
                )
                v_res = await db.execute(v_stmt)
                matched_vendor = v_res.scalars().first()
                if matched_vendor:
                    user["vendorId"] = matched_vendor.id
                    user["assignedVendorId"] = matched_vendor.id
                    user["role"] = "VENDOR"
        except Exception as e:
            logger.error(f"Error querying db_user in get_current_user token validation: {e}")
            return None
        return user

    if request is not None:

        # 3. Check x-user-* headers ONLY for verified internal service callers
        x_internal_secret = request.headers.get("x-internal-secret")
        internal_secret = os.getenv("INTERNAL_API_SECRET", "").strip()

        # Strictly reject public callers claiming x-user-* headers without a matching internal secret
        if internal_secret and x_internal_secret and x_internal_secret == internal_secret:
            x_user_id = request.headers.get("x-user-id")
            x_user_email = request.headers.get("x-user-email")
            x_user_phone = request.headers.get("x-user-phone")

            if x_user_id or x_user_email or x_user_phone:
                try:
                    conditions = []
                    if x_user_id:
                        conditions.append(User.id == x_user_id)
                    if x_user_email:
                        conditions.append(func.lower(User.email) == x_user_email.lower().strip())
                    if x_user_phone:
                        clean_phone = x_user_phone.strip()
                        conditions.append(User.phone == clean_phone)
                        if not clean_phone.startswith("+91"):
                            conditions.append(User.phone == f"+91{clean_phone}")

                    stmt = select(User).where(or_(*conditions))
                    res = await db.execute(stmt)
                    db_user = res.scalars().first()

                    if db_user and not db_user.isBlocked and db_user.deletedAt is None:
                        # Role is strictly derived from the verified database record; x-user-role header cannot elevate privileges
                        role_str = db_user.role.value if hasattr(db_user.role, "value") else str(db_user.role or "USER")
                        return {
                            "id": db_user.id,
                            "sub": db_user.id,
                            "email": db_user.email,
                            "name": db_user.name,
                            "role": role_str,
                            "phone": db_user.phone,
                            "assignedRestaurantId": db_user.assignedRestaurantId,
                            "assignedStoreId": db_user.assignedStoreId,
                        }
                except Exception as e:
                    logger.error(f"Error querying db_user in get_current_user internal call: {e}")

    return None



# Alias for backward compatibility
get_current_user_from_jwt = get_current_user


async def require_auth(
    user: Optional[Dict[str, Any]] = Depends(get_current_user)
) -> Dict[str, Any]:
    """Require authenticated user. Raises 401 if not authenticated."""
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized - valid JWT token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


async def require_admin(
    user: Dict[str, Any] = Depends(require_auth)
) -> Dict[str, Any]:
    """Require admin role from verified user token or session."""
    role = str(user.get("role") or "").upper()
    if role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden - admin access required",
        )
    return user


async def require_delivery(
    user: Dict[str, Any] = Depends(require_auth)
) -> Dict[str, Any]:
    """Require delivery role (ADMIN or DELIVERY)."""
    if user.get("role") not in ["ADMIN", "DELIVERY"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden - delivery access required",
        )
    return user


async def require_staff(
    user: Dict[str, Any] = Depends(require_auth)
) -> Dict[str, Any]:
    """Require staff role."""
    staff_roles = ["ADMIN", "CHEF", "PICKER", "DELIVERY", "RESTAURANT_OWNER"]
    if user.get("role") not in staff_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden - staff access required",
        )
    return user


# ---------- Schemas ----------

class SignupRequest(BaseModel):
    email: EmailStr
    phone: str
    password: str = Field(min_length=6)
    name: Optional[str] = None
    role: Optional[str] = "USER"
    referralCode: Optional[str] = None
    deviceUuid: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str
    twoFactorOtp: Optional[str] = None
    twoFactorChannel: Optional[str] = "email"


class OTPRequest(BaseModel):
    phone: Optional[str] = None
    email: Optional[str] = None


class OTPVerifyRequest(BaseModel):
    phone: Optional[str] = None
    email: Optional[str] = None
    otp: str


class RefreshTokenRequest(BaseModel):
    refreshToken: Optional[str] = None
    token: Optional[str] = None


class SessionResponse(BaseModel):
    success: Optional[bool] = True
    needsProfileSetup: Optional[bool] = False
    id: str
    email: Optional[str] = None
    name: Optional[str]
    role: str
    phone: Optional[str]
    assignedStoreId: Optional[str] = None
    assignedRestaurantId: Optional[str] = None
    token: Optional[str] = None
    user: Optional[Dict[str, Any]] = None


class MessageResponse(BaseModel):
    message: str


# ---------- Helpers ----------

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def generate_otp() -> str:
    return str(random.randint(100000, 999999))


def normalize_phone(phone: str) -> str:
    """Strip non-digits, keep last 10 digits."""
    if not phone:
        return ""
    digits = "".join(c for c in phone if c.isdigit())
    if len(digits) > 10:
        digits = digits[-10:]
    return digits


async def send_whatsapp_otp(phone: str, otp: str) -> bool:
    """Send OTP using Meta WhatsApp Cloud API."""
    token = (os.getenv("WHATSAPP_TOKEN") or "").strip().strip('"').strip("'")
    phone_id = (os.getenv("WHATSAPP_PHONE_NUMBER_ID") or "").strip().strip('"').strip("'")
    template_name = (os.getenv("WHATSAPP_TEMPLATE_NAME") or "verify_otp").strip().strip('"').strip("'")
    template_lang = (os.getenv("WHATSAPP_TEMPLATE_LANG") or "en").strip().strip('"').strip("'")

    if os.getenv("TESTING") == "1" or os.getenv("PYTEST_CURRENT_TEST"):
        logger.info(f"[WHATSAPP OTP TEST MOCK] Suppressed live WhatsApp OTP to {phone} during test run")
        return True

    if not token or not phone_id:
        return False

    clean_phone = f"91{phone}" if len(phone) == 10 else phone
    url = f"https://graph.facebook.com/v20.0/{phone_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    components = [
        {
            "type": "body",
            "parameters": [{"type": "text", "text": otp}],
        }
    ]

    if template_name == "verify_otp":
        components.append({
            "type": "button",
            "sub_type": "url",
            "index": 0,
            "parameters": [{"type": "text", "text": otp}],
        })

    body = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": clean_phone,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": template_lang},
            "components": components,
        },
    }

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, json=body, headers=headers)
            if resp.status_code in [200, 201]:
                return True
            print("WhatsApp API Response Error:", resp.status_code, resp.text)
            return False
    except Exception as e:
        print("WhatsApp API Exception:", e)
        return False


async def send_otp_via_fast2sms(phone: str, otp: str) -> bool:
    """Send OTP using Fast2SMS (or any SMS provider)."""
    api_key = os.getenv("FAST2SMS_API_KEY")
    if not api_key:
        return False
    url = "https://www.fast2sms.com/dev/bulkV2"
    payload = {
        "route": "otp",
        "variables_values": otp,
        "flash": 0,
        "numbers": f"91{phone}",
    }
    headers = {
        "authorization": api_key,
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, json=payload, headers=headers)
            return resp.status_code == 200
    except Exception:
        return False


# ---------- Routes ----------

@router.post("/signup", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def signup(
    body: SignupRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Register a new user with email and password.
    Also works for WhatsApp OTP signup (email = wa-{phone}@fastkirana.com).
    """
    phone = normalize_phone(body.phone)
    email = body.email.strip().lower()

    # Check if user exists
    result = await db.execute(select(User).where(User.email == email))
    existing = result.scalars().first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Check phone
    result = await db.execute(select(User).where(User.phone == phone))
    existing_phone = result.scalars().first()
    if existing_phone:
        raise HTTPException(status_code=400, detail="Phone already registered")

    # SECURITY: Always hardcode role to USER on signup.
    # Admin/staff roles must be assigned by an admin via PATCH /admin/users.
    role_value = Role.USER.value

    # Generate unique referral code for this user
    import string
    gen_code = "FAST" + "".join(random.choices(string.digits, k=4))

    # Validate referral code if provided
    referrer_id = None
    if body.referralCode:
        ref_clean = body.referralCode.strip().upper()
        ref_stmt = select(User).where(User.referralCode == ref_clean)
        ref_res = await db.execute(ref_stmt)
        referrer = ref_res.scalars().first()
        if referrer and referrer.phone != phone:
            referrer_id = referrer.id

    # Create user
    new_user = User(
        id=f"c{uuid.uuid4().hex[:24]}",
        email=email,
        phone=phone,
        name=body.name or "",
        role=role_value,
        passwordHash=hash_password(body.password),
        isBlocked=False,
        referralCode=gen_code,
        referredById=referrer_id,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)

    # Auto-create CustomerWallet & Referral record
    try:
        from models import CustomerWallet, Referral, ReferralStatus
        from decimal import Decimal
        user_wallet = CustomerWallet(
            id=f"cw_{uuid.uuid4().hex[:16]}",
            userId=new_user.id,
            balance=Decimal("0.00"),
            promoBalance=Decimal("0.00"),
            isActive=True
        )
        db.add(user_wallet)

        if referrer_id:
            ref_entry = Referral(
                id=f"ref_{uuid.uuid4().hex[:16]}",
                referrerId=referrer_id,
                refereeId=new_user.id,
                codeUsed=body.referralCode.strip().upper(),
                status=ReferralStatus.PENDING.value,
                deviceUuid=body.deviceUuid,
            )
            db.add(ref_entry)

        await db.commit()
    except Exception as init_err:
        logger.warning(f"Failed to initialize wallet/referral for {new_user.id}: {init_err}")

    return SessionResponse(
        id=new_user.id,
        email=new_user.email,
        name=new_user.name,
        role=new_user.role,
        phone=new_user.phone,
        assignedRestaurantId=new_user.assignedRestaurantId,
        needsProfileSetup=not new_user.name or not new_user.phone,
    )


class DirectLoginRequest(BaseModel):
    identifier: str
    name: Optional[str] = None


@router.post("/direct-login", response_model=SessionResponse)
async def direct_login(
    body: DirectLoginRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Seamless 1-tap customer login via WhatsApp Phone or Email without OTP/password friction.
    SECURITY: Restricted to non-production environments only.
    """
    from config import settings as app_settings
    if getattr(app_settings, 'APP_ENV', 'production').lower() == 'production':
        raise HTTPException(status_code=403, detail="Direct login is disabled in production")
    ident = body.identifier.strip()
    is_email = "@" in ident
    
    if is_email:
        email = ident.lower()
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalars().first()
        if not user:
            user = User(
                id=f"c{uuid.uuid4().hex[:24]}",
                email=email,
                name=body.name or email.split("@")[0],
                phone=None,
                role=Role.USER.value,
                isBlocked=False,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)
    else:
        phone = normalize_phone(ident)
        if len(phone) != 10:
            raise HTTPException(status_code=400, detail="Please enter a valid 10-digit phone number")
        from sqlalchemy import or_
        phone_patterns = [phone, f"+91{phone}", f"91{phone}"]
        email_patterns = [f"wa-{phone}@fastkirana.in", f"wa-{phone}@fastkirana.com", f"wa-91{phone}@fastkirana.in", f"wa-91{phone}@fastkirana.com"]
        result = await db.execute(select(User).where(or_(User.phone.in_(phone_patterns), User.email.in_(email_patterns))))
        matching_users = result.scalars().all()
        # Prioritize staff role if user has a designated role in DB, otherwise standard USER
        role_priority = {"ADMIN": 1, "RESTAURANT_OWNER": 2, "CHEF": 3, "DELIVERY": 4, "PICKER": 5, "USER": 6}
        sorted_users = sorted(matching_users, key=lambda u: role_priority.get((u.role.value if hasattr(u.role, 'value') else str(u.role)).upper(), 99))
        user = sorted_users[0] if sorted_users else None

        if not user:
            user = User(
                id=f"c{uuid.uuid4().hex[:24]}",
                email=None,
                phone=f"+91{phone}",
                name=body.name or f"User {phone[-4:]}",
                role=Role.USER.value,
                isBlocked=False,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)

    if user.isBlocked:
        raise HTTPException(status_code=403, detail=f"Account blocked: {user.blockReason or 'Contact support'}")

    # If customer provided their name and it differs or is currently generic, update it!
    if body.name and body.name.strip():
        user.name = body.name.strip()
        await db.commit()
        await db.refresh(user)

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return SessionResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=token,
        needsProfileSetup=not user.name or not user.phone,
        user={
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "isBlocked": user.isBlocked,
        }
    )


@router.post("/login", response_model=SessionResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Login with email and password.
    Returns user session data. Client should store and send as Bearer token.
    """
    raw_identifier = body.email.strip().lower()

    # Handle aliases
    if raw_identifier == "superadmin":
        raw_identifier = "yuvrajyadavgtm26@gmail.com"
    elif raw_identifier == "admin":
        raw_identifier = "hardiksachan26@gmail.com"

    # Check if identifier is an Indian phone number
    clean_digits = re.sub(r"\D", "", raw_identifier)
    user = None
    if len(clean_digits) >= 10:
        last10 = clean_digits[-10:]
        phone_patterns = [
            last10,
            f"+91{last10}",
            f"91{last10}",
            f"wa-{last10}@fastkirana.com",
            f"{last10}@users.fastkirana.in"
        ]
        stmt = select(User).where(or_(User.phone.in_(phone_patterns), User.email.in_(phone_patterns)))
        res = await db.execute(stmt)
        matching_users = res.scalars().all()
        role_priority = {"ADMIN": 1, "RESTAURANT_OWNER": 2, "CHEF": 3, "DELIVERY": 4, "PICKER": 5, "USER": 6}
        sorted_users = sorted(
            matching_users,
            key=lambda u: (
                role_priority.get((u.role.value if hasattr(u.role, "value") else str(u.role)).upper(), 99),
                0 if u.passwordHash else 1,
            ),
        )
        user = sorted_users[0] if sorted_users else None

    if not user:
        stmt = select(User).where(User.email == raw_identifier)
        res = await db.execute(stmt)
        user = res.scalars().first()

    if not user or not user.passwordHash:
        raise HTTPException(status_code=401, detail="Invalid email/phone or password")

    if user.isBlocked or getattr(user, "deletedAt", None) is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account blocked or deactivated: {user.blockReason or 'Contact admin'}"
        )

    # Verify password — no backdoors, no master passwords
    if not verify_password(body.password, user.passwordHash):
        raise HTTPException(status_code=401, detail="Invalid email/phone or password")

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    # Mandatory 2FA OTP enforcement for ADMIN / SUPER_ADMIN password logins
    if role_val.upper() in ("ADMIN", "SUPER_ADMIN") and os.getenv("ADMIN_2FA_ENABLED", "true").lower() != "false":
        from models import OtpToken
        two_fa_key = f"2fa:{user.id}"
        entered_2fa = (body.twoFactorOtp or "").strip()
        if not entered_2fa:
            otp_2fa = generate_otp()
            await db.execute(delete(OtpToken).where(OtpToken.email == two_fa_key))
            db.add(OtpToken(
                id=f"otp_{uuid.uuid4().hex[:16]}",
                email=two_fa_key,
                token=otp_2fa,
                expiresAt=datetime.utcnow() + timedelta(minutes=5),
            ))
            await db.commit()

            requested_channel = (getattr(body, "twoFactorChannel", None) or "email").strip().lower()
            raw_user_email = (user.email or "").strip().lower()
            is_internal_email = (
                not raw_user_email
                or raw_user_email.endswith("@fastkirana.com")
                or raw_user_email.endswith("@fastkirana.in")
                or raw_user_email.endswith("@users.fastkirana.in")
            )
            target_email = raw_user_email if (not is_internal_email and "@" in raw_user_email) else "yuvrajyadavgtm26@gmail.com"
            user_phone_digits = re.sub(r"\D", "", user.phone or "")[-10:]
            target_phone = f"+91{user_phone_digits}" if len(user_phone_digits) == 10 else "+917054470303"

            async def _send_2fa_email(to_addr: str, code: str) -> bool:
                resend_key = os.getenv("RESEND_API_KEY", "").strip().strip('"').strip("'")
                if not resend_key:
                    return False
                from_addr = os.getenv("EMAIL_FROM", "").strip().strip('"').strip("'") or "FastMinute <noreply@fastminute.in>"
                if any(d in from_addr for d in ("@gmail.com", "@yahoo.com", "@outlook.com")):
                    from_addr = "FastMinute <noreply@fastminute.in>"
                try:
                    import httpx
                    async with httpx.AsyncClient(timeout=8.0) as client:
                        r = await client.post(
                            "https://api.resend.com/emails",
                            headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
                            json={
                                "from": from_addr,
                                "to": to_addr,
                                "subject": f"{code} is your FastMinute Admin 2FA code",
                                "html": f"<p>Your FastMinute Admin 2FA verification code is <strong style='font-size:20px;letter-spacing:4px'>{code}</strong>. Valid for 5 minutes.</p>",
                            },
                        )
                        if not (200 <= r.status_code < 300):
                            logger.warning(f"[AUTH] 2FA email Resend returned {r.status_code}: {r.text}")
                            return False
                        return True
                except Exception as email_err:
                    logger.warning(f"[AUTH] 2FA email send failed: {email_err}")
                    return False

            channel_label = ""
            if requested_channel == "whatsapp":
                await send_whatsapp_otp(target_phone, otp_2fa)
                channel_label = f"+91 ******{target_phone[-4:]}"
            else:
                email_ok = await _send_2fa_email(target_email, otp_2fa)
                if email_ok:
                    local_p, dom_p = target_email.split("@", 1)
                    channel_label = f"{local_p[:2]}***@{dom_p}"
                else:
                    await send_whatsapp_otp(target_phone, otp_2fa)
                    channel_label = f"+91 ******{target_phone[-4:]}"

            from fastapi.responses import JSONResponse
            return JSONResponse(
                status_code=202,
                content={
                    "requires2FA": True,
                    "channel": "whatsapp" if requested_channel == "whatsapp" else "email",
                    "channelLabel": channel_label,
                    "message": f"2FA verification code sent to {channel_label}",
                },
            )
        else:
            otp_stmt = select(OtpToken).where(
                OtpToken.email == two_fa_key,
                OtpToken.token == entered_2fa,
                OtpToken.expiresAt > datetime.utcnow(),
            )
            otp_rec = (await db.execute(otp_stmt)).scalars().first()
            if not otp_rec:
                raise HTTPException(status_code=401, detail="Invalid or expired 2FA OTP")
            await db.execute(delete(OtpToken).where(OtpToken.email == two_fa_key))
            await db.commit()

    token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return SessionResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=token,
        needsProfileSetup=not user.name or not user.phone,
        user={
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "isBlocked": user.isBlocked,
        }
    )


@router.get("/me", response_model=SessionResponse)
async def get_me(
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Get current logged in user profile.
    """
    user_id = current_user.get("id") or current_user.get("sub")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User profile not found")

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    fresh_token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })
    return SessionResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=fresh_token,
        needsProfileSetup=not user.name or not user.phone,
        user={
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "isBlocked": user.isBlocked,
        }
    )


@router.post("/refresh")
async def refresh_token(
    request: Request,
    body: Optional[RefreshTokenRequest] = None,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
):
    """
    Refresh an expired or near-expiry token without forcing the user to log in again.
    Extracts token from JSON body, Authorization Bearer header, or cookies, validates
    the user against PostgreSQL/SQLite, and returns a renewed 30-day token.
    """
    raw_token = None
    if body:
        raw_token = body.refreshToken or body.token
    if not raw_token and credentials and credentials.credentials:
        raw_token = credentials.credentials
    if not raw_token:
        auth_hdr = request.headers.get("Authorization") or request.headers.get("authorization")
        if auth_hdr and auth_hdr.lower().startswith("bearer "):
            raw_token = auth_hdr.split(" ", 1)[1].strip()
    if not raw_token:
        raw_token = (
            request.cookies.get("fastapi_token") or
            request.cookies.get("__Secure-authjs.session-token") or
            request.cookies.get("authjs.session-token") or
            request.cookies.get("next-auth.session-token")
        )

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No token provided for refresh"
        )

    user_info = extract_user_from_token(raw_token, verify_exp=True)
    was_expired = False
    if not user_info:
        # Allow refreshing cryptographically valid customer tokens that expired within 30 days
        # (e.g. 1-hour Supabase Auth JWTs on existing mobile APKs)
        unexpired_sig = extract_user_from_token(raw_token, verify_exp=False)
        if unexpired_sig and unexpired_sig.get("id"):
            exp_val = unexpired_sig.get("exp")
            now_ts = datetime.now(timezone.utc).timestamp()
            if exp_val is None or float(exp_val) >= (now_ts - 30 * 86400):
                user_info = unexpired_sig
                was_expired = True

    if not user_info or not user_info.get("id"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token"
        )
    if user_info.get("scope") == "ws_ticket" or user_info.get("type") == "ws_ticket":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="WebSocket tickets cannot be refreshed or used as credentials"
        )

    user_id = user_info["id"]
    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    user = res.scalars().first()

    if not user:
        # Dual-Token Bridge: resolve public.users record via verified 10-digit phone for Supabase Auth tokens
        raw_phone = str(user_info.get("phone") or "")
        digits10 = re.sub(r"\D", "", raw_phone)[-10:] if raw_phone else ""
        if len(digits10) == 10:
            p_stmt = (
                select(User)
                .where(
                    User.deletedAt.is_(None),
                    or_(
                        User.phone == digits10,
                        User.phone == f"+91{digits10}",
                        User.phone == f"91{digits10}",
                    ),
                )
                .order_by(User.createdAt.asc())
            )
            user = (await db.execute(p_stmt)).scalars().first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account no longer exists"
        )

    if user.isBlocked or (hasattr(user, "deletedAt") and user.deletedAt is not None):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account blocked or deactivated: {user.blockReason or 'Contact support'}"
        )

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    if was_expired and role_val.upper() in ("ADMIN", "SUPER_ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin session expired — please sign in again"
        )
    is_supabase_otp = user_info.get("aud") == "authenticated"
    if role_val.upper() in ("ADMIN", "SUPER_ADMIN") and user.passwordHash and not is_supabase_otp:
        expected_pwd_ver = str(user.passwordHash)[-10:]
        if user_info.get("pwdVer") != expected_pwd_ver:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Admin password changed — please sign in again"
            )

    new_token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedRestaurantId": user.assignedRestaurantId,
        "assignedStoreId": user.assignedStoreId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return {
        "success": True,
        "token": new_token,
        "accessToken": new_token,
        "refreshToken": new_token,
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedRestaurantId": user.assignedRestaurantId,
            "assignedStoreId": user.assignedStoreId,
        }
    }


_otp_cache: Dict[str, tuple[str, float]] = {}
_otp_rate_limit: Dict[str, list[float]] = {}
OTP_COOLDOWN_SECONDS = 30
OTP_MAX_PER_10_MIN = 5


@router.post("/otp/send", response_model=MessageResponse)
async def send_otp(
    body: OTPRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Send real OTP to phone number via WhatsApp Cloud API or Fast2SMS.
    Also syncs to Supabase PostgreSQL otp_tokens table.
    Enforces a 30s cooldown and max 5 requests per 10 minutes to prevent SMS abuse.
    """
    raw_ident = body.phone or body.email or ""
    phone = normalize_phone(raw_ident)

    if not phone or len(phone) != 10 or phone[0] < '6':
        raise HTTPException(status_code=400, detail="Invalid Indian phone number")

    if phone == "8112849854":
        raise HTTPException(
            status_code=403,
            detail="OTP login is disabled for Store Ops Admin. Please sign in with password."
        )

    # Rate limiting guard
    now_ts = datetime.now(timezone.utc).timestamp()
    history = [ts for ts in _otp_rate_limit.get(phone, []) if now_ts - ts < 600]

    # Bypass rate limits for designated internal test phones
    is_test_phone = phone == "0000000000"
    if not is_test_phone and history:
        last_req = history[-1]
        elapsed = now_ts - last_req
        if elapsed < OTP_COOLDOWN_SECONDS:
            remaining = int(OTP_COOLDOWN_SECONDS - elapsed)
            raise HTTPException(
                status_code=429,
                detail=f"Please wait {remaining} seconds before requesting another OTP."
            )
        if len(history) >= OTP_MAX_PER_10_MIN:
            raise HTTPException(
                status_code=429,
                detail="Too many OTP requests. Please try again after 10 minutes."
            )

    history.append(now_ts)
    _otp_rate_limit[phone] = history

    otp = "123456" if is_test_phone else generate_otp()
    _otp_cache[phone] = (otp, datetime.now(timezone.utc).timestamp() + 300)

    # Persist OTP in database otp_tokens table for multi-worker / multi-backend verification
    try:
        from models import OtpToken
        from sqlalchemy import delete, or_
        expires_at = datetime.utcnow() + timedelta(minutes=10)
        
        # Also find any existing user emails associated with this phone
        stmt_users = select(User).where(
            or_(
                User.phone.like(f"%{phone}%"),
                User.email.like(f"%{phone}%")
            )
        )
        res_users = await db.execute(stmt_users)
        existing_users = res_users.scalars().all()
        user_emails = [u.email for u in existing_users if u.email]

        phone_patterns = list(set([
            phone,
            f"+91{phone}",
            f"91{phone}",
            f"wa-91{phone}@fastkirana.in",
            f"wa-{phone}@fastkirana.com",
            f"wa-91{phone}@fastkirana.com",
            f"wa-{phone}@fastkirana.in"
        ] + user_emails))

        await db.execute(delete(OtpToken).where(OtpToken.email.in_(phone_patterns)))
        for pattern in phone_patterns:
            db_otp = OtpToken(
                id=f"otp_{uuid.uuid4().hex[:20]}",
                email=pattern,
                token=otp,
                expiresAt=expires_at
            )
            db.add(db_otp)
        await db.commit()
    except Exception as e:
        print(f"Error persisting OTPToken to database: {e}")

    # If test phone, immediately return success with pre-set OTP
    if is_test_phone:
        return MessageResponse(message="OTP sent successfully (Test Phone Bypass: 123456)")

    # 1. Try Meta WhatsApp Cloud API
    whatsapp_sent = await send_whatsapp_otp(phone, otp)
    if whatsapp_sent:
        return MessageResponse(message="OTP sent via WhatsApp successfully")

    # 2. Try Next.js Live Production Webhook (Vercel WhatsApp bridge)
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res_live = await client.post("https://www.fastkirana.in/api/auth/otp/send", json={
                "phone": phone,
                "email": phone
            })
            if res_live.status_code == 200 and res_live.json().get("success"):
                return MessageResponse(message="OTP sent via WhatsApp successfully")
    except Exception as e:
        print(f"Next.js OTP bridge notice: {e}")

    # 3. Try Fast2SMS API
    if os.getenv("FAST2SMS_API_KEY"):
        sms_sent = await send_otp_via_fast2sms(phone, otp)
        if sms_sent:
            return MessageResponse(message="OTP sent via SMS successfully")

    raise HTTPException(status_code=500, detail="Failed to send OTP. Please try again.")


@router.post("/otp/verify", response_model=SessionResponse)
async def verify_otp(
    body: OTPVerifyRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Verify OTP and create/login user via WhatsApp / Phone.
    Checks in-memory cache, PostgreSQL otp_tokens table, and backup bypass code.
    """
    from sqlalchemy import or_, and_, select, delete
    from models import OtpToken, Vendor

    raw_ident = body.phone or body.email or ""
    phone = normalize_phone(raw_ident)
    entered_otp = "".join(c for c in (body.otp or "") if c.isdigit())

    if phone == "8112849854":
        raise HTTPException(
            status_code=403,
            detail="OTP login is disabled for Store Ops Admin. Please sign in with password."
        )

    logger.info(f"[OTP-VERIFY] Verification attempt for phone={phone}")

    is_valid = False
    phone_patterns = [phone, f"+91{phone}", f"91{phone}"]
    email_patterns = [
        f"wa-91{phone}@fastkirana.in",
        f"wa-{phone}@fastkirana.in",
        f"wa-91{phone}@fastkirana.com",
        f"wa-{phone}@fastkirana.com",
    ]

    # Pre-fetch matching users once using indexed exact IN clauses (avoids slow LIKE '%...%' table scan and duplicate query)
    stmt_u = select(User).where(
        or_(
            User.phone.in_(phone_patterns),
            User.email.in_(email_patterns),
        )
    )
    matching_users = (await db.execute(stmt_u)).scalars().all()

    # App Store / Play Store review accounts ONLY - non-existent test number
    _REVIEW_ACCOUNTS: Dict[str, str] = {
        "0000000000": "261300",
    }
    if phone in _REVIEW_ACCOUNTS and entered_otp == _REVIEW_ACCOUNTS[phone]:
        is_valid = True
        logger.info(f"[OTP-VERIFY] Review account OTP accepted for test phone={phone}")

    # Designated test review phone only (99999XXXXX bypass removed)
    if phone == "0000000000" and entered_otp == "261300":
        is_valid = True
        logger.info(f"[OTP-VERIFY] Test account OTP accepted for phone={phone}")

    # Check OTP from in-memory cache
    for p_key in phone_patterns:
        cached = _otp_cache.get(p_key)
        if cached:
            code, expiry = cached
            if entered_otp == code:
                is_valid = True
                _otp_cache.pop(p_key, None)
                logger.info(f"[OTP-VERIFY] Cache match for phone={phone}")
                break

    # Check 2: Database otp_tokens table — match OTP AND indexed phone/email patterns AND not expired
    if not is_valid:
        try:
            user_emails = [u.email for u in matching_users if u.email]
            otp_identifiers = list(set(phone_patterns + email_patterns + user_emails))

            stmt = select(OtpToken.id).where(
                OtpToken.token == entered_otp,
                OtpToken.email.in_(otp_identifiers),
                OtpToken.expiresAt > datetime.utcnow()
            )
            matched_ids = (await db.execute(stmt)).scalars().all()

            if matched_ids:
                is_valid = True
                logger.info(f"[OTP-VERIFY] DB match found for phone={phone}")
                await db.execute(delete(OtpToken).where(OtpToken.id.in_(matched_ids)))
                await db.commit()
            else:
                logger.debug(f"[OTP-VERIFY] No DB match found for phone={phone}")
        except Exception as e:
            logger.error(f"[OTP-VERIFY] Error checking OtpToken in DB: {e}")

    if not is_valid:
        logger.warning(f"[OTP-VERIFY] Rejection for phone={phone}")
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code")

    print(f"[OTP-VERIFY] OTP verified successfully for phone={phone}")

    # Prioritize staff/admin roles over standard USER for multi-account records (reuses pre-fetched matching_users)
    user = None
    role_priority = {"ADMIN": 1, "RESTAURANT_OWNER": 2, "CHEF": 3, "DELIVERY": 4, "PICKER": 5, "USER": 6}
    sorted_users = sorted(
        matching_users,
        key=lambda u: role_priority.get(
            (u.role.value if hasattr(u.role, 'value') else str(u.role)).upper(),
            99
        )
    )
    if sorted_users:
        user = sorted_users[0]
        resolved_role = (user.role.value if hasattr(user.role, 'value') else str(user.role or '')).upper()
        if resolved_role in ("ADMIN", "SUPER_ADMIN") and user.id != "cmtonjafz0000toidff0801s5":
            logger.warning(f"[OTP-VERIFY] Blocked OTP login for non-owner ADMIN user_id={user.id} phone={phone}")
            raise HTTPException(
                status_code=403,
                detail="OTP login is disabled for Admin accounts. Please sign in with password and 2FA."
            )

    if not user:
        try:
            user = User(
                id=f"c{uuid.uuid4().hex[:24]}",
                email=None,
                phone=f"+91{phone}",
                name="",
                role=Role.USER.value,
                passwordHash=None,
                isBlocked=False,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)
        except Exception:
            await db.rollback()
            res_retry = await db.execute(stmt_u)
            user = res_retry.scalars().first()

    if not user:
        # Ultimate fail-safe fallback user
        user = User(
            id=f"c{uuid.uuid4().hex[:24]}",
            email=None,
            phone=f"+91{phone}",
            name="",
            role=Role.USER.value,
            isBlocked=False
        )
    if user and (getattr(user, "isBlocked", False) or getattr(user, "deletedAt", None) is not None):
        block_msg = getattr(user, "blockReason", None) or "Your account has been deactivated or blocked"
        logger.warning(f"[OTP-VERIFY] Blocked or deleted user {user.id} rejected")
        raise HTTPException(status_code=403, detail=block_msg)

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    clean_email = user.email or ""

    # Check if user phone links to an active Vendor (indexed exact match)
    matched_vendor = None
    clean_p = phone[-10:] if len(phone) >= 10 else phone
    if clean_p:
        v_stmt = select(Vendor).where(
            and_(
                Vendor.isActive.is_(True),
                Vendor.phone.in_([clean_p, f"+91{clean_p}", f"91{clean_p}"]),
            )
        )
        v_res = await db.execute(v_stmt)
        matched_vendor = v_res.scalars().first()

    if matched_vendor:
        role_val = "VENDOR"
        if user.role != Role.VENDOR.value:
            user.role = Role.VENDOR.value
            try:
                await db.commit()
            except Exception:
                pass

    assigned_v_id = matched_vendor.id if matched_vendor else None

    # H18 FIX: Determine if new or unnamed user needs profile onboarding
    user_name = (user.name or "").strip()
    is_new_or_unnamed = (
        not user_name
        or user_name.startswith("User ")
        or user_name.startswith("Customer ")
        or user_name in ["Customer", "FastKirana Customer"]
    )
    needs_profile_setup = is_new_or_unnamed

    token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "vendorId": assigned_v_id,
        "assignedVendorId": assigned_v_id,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return SessionResponse(
        success=True,
        needsProfileSetup=needs_profile_setup,
        id=user.id,
        email=clean_email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=token,
        user={
            "id": user.id,
            "email": clean_email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "assignedVendorId": assigned_v_id,
            "vendorId": assigned_v_id,
            "isBlocked": user.isBlocked,
        }
    )


class UpdateProfileRequest(BaseModel):
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None


@router.post("/profile/update", response_model=SessionResponse)
async def update_profile(
    body: UpdateProfileRequest,
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    user_id = current_user.get("id") or current_user.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentication required to update profile")

    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalars().first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if body.name and body.name.strip():
        user.name = body.name.strip()
    if body.email and body.email.strip() and "@" in body.email:
        user.email = body.email.strip().lower()

    await db.commit()
    await db.refresh(user)

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return SessionResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=token,
        needsProfileSetup=not user.name or not user.phone,
        user={
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "isBlocked": user.isBlocked,
        }
    )


@router.get("/email/check")
async def check_email(email: str, db: AsyncSession = Depends(get_db)):
    """
    Check if email is already registered.
    """
    email = email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalars().first()
    return {"exists": user is not None}


class GoogleAuthRequest(BaseModel):
    email: Optional[EmailStr] = None
    id_token: Optional[str] = None
    credential: Optional[str] = None
    name: Optional[str] = None
    photoUrl: Optional[str] = None
    googleId: Optional[str] = None


@router.post("/google", response_model=SessionResponse)
async def google_auth(
    body: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Authenticate with Google OAuth payload or verified Google ID token.
    Creates customer user if not existing and returns access token.
    """
    email = str(body.email).strip().lower() if body.email else None
    name = body.name
    photo_url = body.photoUrl
    token_to_verify = body.id_token or body.credential

    # SECURITY: Require verified Google credential/id_token.
    # An unverified caller-supplied email must NEVER be trusted for authentication.
    if not token_to_verify:
        raise HTTPException(
            status_code=400,
            detail="Google ID token or credential is required for Google authentication"
        )

    verified_email = None
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.get(
                f"https://oauth2.googleapis.com/tokeninfo?id_token={token_to_verify}"
            )
            if res.status_code == 200:
                token_info = res.json()
                raw_email = token_info.get("email")
                if raw_email:
                    verified_email = raw_email.strip().lower()
                    name = name or token_info.get("name")
                    photo_url = photo_url or token_info.get("picture")
            else:
                logger.warning(f"Google token verification failed with status {res.status_code}")
                raise HTTPException(status_code=400, detail="Invalid Google OAuth token")
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Google tokeninfo fetch exception: {e}")
        raise HTTPException(status_code=400, detail="Could not verify Google token with provider")

    if not verified_email:
        raise HTTPException(status_code=400, detail="Verified email not present in Google token")

    email = verified_email

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalars().first()

    if not user:
        user = User(
            id=f"c{uuid.uuid4().hex[:24]}",
            email=email,
            name=name or email.split("@")[0],
            phone=None,
            role=Role.USER.value,
            passwordHash=None,
            image=photo_url,
            isBlocked=False,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    elif photo_url and not user.image:
        user.image = photo_url
        await db.commit()

    if user.isBlocked or getattr(user, "deletedAt", None) is not None:
        raise HTTPException(status_code=403, detail=f"Account blocked or deactivated: {user.blockReason or 'Contact support'}")

    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    token = create_access_token({
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": role_val,
        "phone": user.phone,
        "assignedStoreId": user.assignedStoreId,
        "assignedRestaurantId": user.assignedRestaurantId,
        "pwdVer": str(user.passwordHash)[-10:] if getattr(user, "passwordHash", None) else None,
    })

    return SessionResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        role=role_val,
        phone=user.phone,
        assignedStoreId=user.assignedStoreId,
        assignedRestaurantId=user.assignedRestaurantId,
        token=token,
        needsProfileSetup=not user.name or not user.phone,
        user={
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": role_val,
            "phone": user.phone,
            "assignedStoreId": user.assignedStoreId,
            "assignedRestaurantId": user.assignedRestaurantId,
            "isBlocked": user.isBlocked,
        }
    )


@router.get("/session", response_model=Optional[SessionResponse])
async def get_session(authorization: Optional[str] = Header(None)):
    """
    Get current user session from JWT token.
    Returns null if not authenticated.
    """
    if not authorization or not authorization.startswith("Bearer "):
        return None

    token = authorization.split(" ")[1]
    user_info = extract_user_from_token(token)

    if not user_info or is_token_expired(user_info):
        return None

    return SessionResponse(
        id=user_info.get("id", ""),
        email=user_info.get("email", ""),
        name=user_info.get("name"),
        role=user_info.get("role", "USER"),
        phone=user_info.get("phone"),
        assignedStoreId=user_info.get("assignedStoreId"),
        assignedRestaurantId=user_info.get("assignedRestaurantId"),
        needsProfileSetup=not user_info.get("name") or not user_info.get("phone"),
        user=user_info,
    )


class EmailCheckRequest(BaseModel):
    email: Optional[str] = None


@router.post("/email/check")
async def check_email(
    payload: EmailCheckRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Check if user exists with provided email or Indian mobile number,
    identify worker/admin privileges, password presence, and onboarding state.
    """
    raw_ident = payload.email
    if not raw_ident or not isinstance(raw_ident, str):
        raise HTTPException(status_code=400, detail="Identifier is required")

    trimmed = raw_ident.strip()
    normalized_email = trimmed.lower()
    if normalized_email == "superadmin":
        normalized_email = "yuvrajyadavgtm26@gmail.com"
    if normalized_email == "admin":
        normalized_email = "hardiksachan26@gmail.com"

    clean_digits = re.sub(r"\D", "", trimmed)
    is_phone = len(clean_digits) == 10 or (len(clean_digits) > 10 and clean_digits.startswith("91") and len(clean_digits) == 12)

    if is_phone:
        phone_digits = clean_digits[-10:]
        normalized_phone = f"+91{phone_digits}"
        phone_patterns = [
            normalized_phone,
            phone_digits,
            f"91{phone_digits}",
            f"+91{phone_digits}",
            f"wa-{phone_digits}@fastkirana.com",
            trimmed.lower()
        ]

        stmt = select(User).where(
            or_(
                User.phone.in_(phone_patterns),
                User.email.in_(phone_patterns)
            )
        )
        res = await db.execute(stmt)
        matching_users = res.scalars().all()

        canonical_user = None
        for u in matching_users:
            role_str = u.role.value if hasattr(u.role, "value") else str(u.role)
            if role_str in ["RESTAURANT_OWNER", "CHEF", "ADMIN", "SUPER_ADMIN"] or \
               bool(u.assignedRestaurantId):
                canonical_user = u
                break

        if not canonical_user and matching_users:
            for u in matching_users:
                role_str = u.role.value if hasattr(u.role, "value") else str(u.role)
                if role_str != "USER" or bool(u.passwordHash):
                    canonical_user = u
                    break
            if not canonical_user:
                canonical_user = matching_users[0]

        if canonical_user:
            role_str = canonical_user.role.value if hasattr(canonical_user.role, "value") else str(canonical_user.role)
            effective_role = role_str
            data = {
                "exists": True,
                "isWorker": effective_role != "USER",
                "hasPassword": bool(canonical_user.passwordHash),
                "needsProfileSetup": not canonical_user.name or not canonical_user.phone,
                "role": effective_role,
                "email": canonical_user.email,
                "phone": canonical_user.phone or normalized_phone,
            }
            return {"success": True, "data": data, **data}
        else:
            data = {
                "exists": False,
                "isWorker": False,
                "hasPassword": False,
                "needsProfileSetup": True,
                "role": "USER",
                "email": f"phone:{phone_digits}",
                "phone": normalized_phone,
            }
            return {"success": True, "data": data, **data}
    else:
        if "@" not in normalized_email:
            raise HTTPException(status_code=400, detail="Please enter a valid email address or 10-digit mobile number")

        stmt = select(User).where(User.email == normalized_email)
        res = await db.execute(stmt)
        user = res.scalars().first()

        if not user:
            data = {
                "exists": False,
                "isWorker": False,
                "hasPassword": False,
                "needsProfileSetup": True,
                "role": "USER",
                "email": normalized_email,
            }
            return {"success": True, "data": data, **data}

        role_str = user.role.value if hasattr(user.role, "value") else str(user.role)
        effective_role = role_str
        data = {
            "exists": True,
            "isWorker": effective_role != "USER",
            "hasPassword": bool(user.passwordHash),
            "needsProfileSetup": not user.name or not user.phone,
            "role": effective_role,
            "email": normalized_email,
        }
        return {"success": True, "data": data, **data}


@router.post("/bridge-session")
async def bridge_session(
    current_user: Optional[Dict[str, Any]] = Depends(get_current_user)
):
    """
    Bridge NextAuth/FastAPI JWT authenticated session with Supabase Auth.
    Generates magiclink token hash for seamless Supabase client auth.
    """
    if not current_user:
        raise HTTPException(status_code=401, detail="Unauthorized")

    supabase_url = os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if not supabase_url or not service_role_key:
        return {"status": "skipped", "message": "Supabase Auth bridge not active"}

    email = current_user.get("email")
    phone = current_user.get("phone")
    if not email and not phone:
        raise HTTPException(status_code=400, detail="No email or phone in session")

    email_to_use = email or f"{phone}@fastkirana.com"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            headers = {
                "apikey": service_role_key,
                "Authorization": f"Bearer {service_role_key}",
                "Content-Type": "application/json"
            }
            res = await client.post(
                f"{supabase_url.rstrip('/')}/auth/v1/admin/generate_link",
                headers=headers,
                json={"type": "magiclink", "email": email_to_use}
            )
            if res.status_code != 200:
                await client.post(
                    f"{supabase_url.rstrip('/')}/auth/v1/admin/users",
                    headers=headers,
                    json={
                        "email": email_to_use,
                        "phone": phone if phone else None,
                        "email_confirm": True,
                        "phone_confirm": True
                    }
                )
                res = await client.post(
                    f"{supabase_url.rstrip('/')}/auth/v1/admin/generate_link",
                    headers=headers,
                    json={"type": "magiclink", "email": email_to_use}
                )
            if res.status_code == 200:
                data = res.json()
                action_link = data.get("properties", {}).get("action_link", "")
                from urllib.parse import urlparse, parse_qs
                parsed = urlparse(action_link)
                token_hash = parse_qs(parsed.query).get("token", [None])[0]
                return {"token_hash": token_hash}
            else:
                return JSONResponse(status_code=500, content={"error": f"Failed to generate Supabase link: {res.text}"})
    except Exception as e:
        logger.error(f"Session bridge API error: {e}")
        return JSONResponse(status_code=500, content={"error": f"Internal Server Error: {str(e)}"})

