"""
JWT validation utilities for FastAPI.
Validates NextAuth.js JWT tokens using the same AUTH_SECRET.
"""

import os
import jwt
from typing import Optional, Dict, Any
from datetime import datetime, timezone, timedelta


def get_clean_secret(key: str) -> str:
    """Clean environment variable (removes quotes if copy-pasted with quotes)."""
    val = os.getenv(key, "")
    val = val.strip()
    if val.startswith('"') and val.endswith('"'):
        val = val[1:-1]
    if val.startswith("'") and val.endswith("'"):
        val = val[1:-1]
    return val.strip()


def validate_auth_secret(secret: Optional[str] = None, env: Optional[str] = None) -> str:
    s = (secret if secret is not None else get_clean_secret("AUTH_SECRET")).strip()
    e_raw = env if env is not None else (
        os.getenv("APP_ENV")
        or os.getenv("NODE_ENV")
        or os.getenv("ENVIRONMENT")
        or ("production" if str(os.getenv("PRODUCTION", "")).lower() in ("true", "1") else "")
        or ""
    )
    is_prod = str(e_raw).strip().lower() in ("production", "prod", "true", "1")
    if is_prod:
        if not s:
            raise RuntimeError("AUTH_SECRET environment variable is required in production and cannot be empty")
        if s.startswith("ci_test_") or s in ("placeholder", "secret", "changeme"):
            raise RuntimeError("Insecure placeholder AUTH_SECRET detected in production environment")
    return s


# Get NextAuth secret (must be same as Next.js)
AUTH_SECRET = validate_auth_secret()


import base64
import json
import os
import jwt
from typing import Optional, Dict, Any
from datetime import datetime, timezone, timedelta
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes


def base64url_decode(input_str: str) -> bytes:
    rem = len(input_str) % 4
    if rem > 0:
        input_str += '=' * (4 - rem)
    return base64.urlsafe_b64decode(input_str.encode('utf-8'))


def decrypt_jwe(token: str, secret_str: str) -> Optional[Dict[str, Any]]:
    if not secret_str:
        return None
    try:
        parts = token.split('.')
        if len(parts) != 5:
            return None
        
        header_b64, _, iv_b64, ciphertext_b64, tag_b64 = parts
        
        iv = base64url_decode(iv_b64)
        ciphertext = base64url_decode(ciphertext_b64)
        tag = base64url_decode(tag_b64)
        data = ciphertext + tag
        aad = header_b64.encode('utf-8')
        
        info_candidates = [
            b"NextAuth.js Generated Encryption Key",
            b"Auth.js Generated Encryption Key",
            b"NextAuth.js Generated Encryption Key (dir)",
            b"",
        ]
        
        for info in info_candidates:
            try:
                hkdf = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"", info=info)
                derived_key = hkdf.derive(secret_str.encode('utf-8'))
                aesgcm = AESGCM(derived_key)
                decrypted = aesgcm.decrypt(iv, data, aad)
                return json.loads(decrypted.decode('utf-8'))
            except Exception:
                continue
        return None
    except Exception:
        return None


def decode_nextauth_jwt(token: str, verify_exp: bool = True) -> Optional[Dict[str, Any]]:
    """
    Decode NextAuth.js JWT or JWE encrypted token.
    Supports both standard HS256 JWTs and encrypted JWE tokens.
    """
    if not token:
        return None
        
    secret = get_clean_secret("AUTH_SECRET") or AUTH_SECRET
    if not secret:
        return None

    # 1. Try plain HS256 JWT decode
    try:
        options = {
            "verify_signature": True,
            "verify_exp": verify_exp,
        }
        if verify_exp:
            options["require"] = ["exp"]

        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            options=options
        )
        return payload
    except Exception:
        pass

    # 2. Try NextAuth JWE decryption
    jwe_payload = decrypt_jwe(token, secret)
    if jwe_payload:
        if verify_exp and is_token_expired(jwe_payload):
            return None
        return jwe_payload

    # 3. Dual-Token Bridge: Try Supabase JWT
    supabase_payload = decode_supabase_jwt(token, verify_exp=verify_exp)
    if supabase_payload:
        return supabase_payload

    return None


_supabase_jwk_client: Optional[Any] = None


def _get_supabase_url() -> str:
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL") or "https://bberzasmxwioxjynbuaf.supabase.co"
    return url.strip().rstrip("/")


def _get_supabase_jwk_client() -> Any:
    global _supabase_jwk_client
    if _supabase_jwk_client is None and hasattr(jwt, "PyJWKClient"):
        jwks_url = f"{_get_supabase_url()}/auth/v1/.well-known/jwks.json"
        _supabase_jwk_client = jwt.PyJWKClient(jwks_url, cache_keys=True)
    return _supabase_jwk_client


def _extract_supabase_claims(payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not payload or not payload.get("sub") or payload.get("is_anonymous") is True:
        return None
    user_meta = payload.get("user_metadata") or {}
    app_meta = payload.get("app_metadata") or {}
    # Security: NEVER read role or authorization claims from user_metadata (user-editable).
    # Only trust app_metadata for role/store/restaurant/vendor privileges.
    app_role = app_meta.get("role")
    role = str(app_role).strip() if isinstance(app_role, str) and app_role.strip() else "USER"
    return {
        "id": payload.get("sub"),
        "sub": payload.get("sub"),
        "email": payload.get("email") or user_meta.get("email"),
        "name": user_meta.get("name"),
        "phone": payload.get("phone") or user_meta.get("phone"),
        "role": role,
        "assignedStoreId": app_meta.get("assignedStoreId"),
        "assignedRestaurantId": app_meta.get("assignedRestaurantId"),
        "vendorId": app_meta.get("vendorId"),
        "aud": payload.get("aud") or "authenticated",
        "exp": payload.get("exp"),
    }


def decode_supabase_jwt(token: str, verify_exp: bool = True) -> Optional[Dict[str, Any]]:
    """Decode Supabase Auth JWT token (Dual-Token Bridge: HS256 & ECC P-256 ES256 JWKS)."""
    expected_issuer = f"{_get_supabase_url()}/auth/v1"
    options = {
        "verify_signature": True,
        "verify_exp": verify_exp,
        "verify_aud": True,
        "verify_iss": True,
    }
    if verify_exp:
        options["require"] = ["exp"]

    # 1. Try HS256 legacy Supabase JWT Secret
    supabase_secret = get_clean_secret("SUPABASE_JWT_SECRET")
    if supabase_secret:
        try:
            payload = jwt.decode(
                token,
                supabase_secret,
                algorithms=["HS256"],
                audience="authenticated",
                issuer=expected_issuer,
                options=options,
            )
            extracted = _extract_supabase_claims(payload)
            if extracted:
                return extracted
        except Exception:
            pass

    # 2. Try ES256 (ECC P-256) via Supabase JWKS
    jwk_client = _get_supabase_jwk_client()
    if jwk_client is not None:
        try:
            signing_key = jwk_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256"],
                audience="authenticated",
                issuer=expected_issuer,
                options=options,
            )
            extracted = _extract_supabase_claims(payload)
            if extracted:
                return extracted
        except Exception:
            pass

    return None


def extract_user_from_token(token: str, verify_exp: bool = True) -> Optional[Dict[str, Any]]:
    """
    Extract user info from NextAuth JWT.

    Returns dict with: id, email, role, phone, assignedRestaurantId, scope, type, exp
    or None if token invalid.
    """
    payload = decode_nextauth_jwt(token, verify_exp=verify_exp)
    if not payload:
        return None

    exp = payload.get("exp")
    if not exp:
        return None

    # Reject WebSocket single-purpose tickets from acting as REST/API credentials
    if payload.get("scope") == "ws_ticket" or payload.get("type") == "ws_ticket":
        return None

    # NextAuth.js v4/v5 puts user data directly in token
    # Field names match auth.config.ts callbacks
    return {
        "id": payload.get("id") or payload.get("sub"),
        "email": payload.get("email"),
        "name": payload.get("name"),
        "role": payload.get("role", "USER"),
        "phone": payload.get("phone"),
        "vendorId": payload.get("vendorId"),
        "assignedRestaurantId": payload.get("assignedRestaurantId"),
        "assignedStoreId": payload.get("assignedStoreId"),
        "exp": exp,
        "scope": payload.get("scope"),
        "type": payload.get("type"),
        "channel": payload.get("channel"),
        "pwdVer": payload.get("pwdVer"),
        "aud": payload.get("aud"),
    }


def is_token_expired(token_payload: Dict[str, Any]) -> bool:
    """Check if token is expired (with 30s buffer). Tokens without exp are expired/invalid."""
    exp = token_payload.get("exp")
    if not exp:
        return True
    try:
        return datetime.now(timezone.utc).timestamp() > (float(exp) - 30)
    except Exception:
        return True


def create_access_token(data: dict, expires_delta: Optional[Any] = None) -> str:
    """Create a signed JWT token matching NextAuth and FastAPI auth requirements."""
    secret = get_clean_secret("AUTH_SECRET") or AUTH_SECRET
    if not secret:
        raise RuntimeError("AUTH_SECRET is not configured")
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(days=30)
    to_encode.update({"exp": int(expire.timestamp())})
    if "id" in to_encode and "sub" not in to_encode:
        to_encode["sub"] = to_encode["id"]
    return jwt.encode(to_encode, secret, algorithm="HS256")