from fastapi import APIRouter, Depends, HTTPException, status, Query, Body, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import desc, func, and_, or_, text
from typing import List, Dict, Any, Optional
from datetime import datetime, time, timedelta, timezone
import urllib.parse
import math
import re
from pydantic import BaseModel, Field

from database import get_db, AsyncSessionLocal
from models import Order, OrderItem, RiderWallet, CashDepositTransaction, User, Address, OrderStatus, PaymentMethod, PaymentStatus, StoreSetting
from routers.auth import require_auth
from routers.websockets import manager
from routers.orders import send_pwa_notification_to_user

# In-memory deduplication set for 500m proximity arrival alerts (max 2,000 orders)
_arriving_soon_alerted_orders = set()


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate great circle distance between two GPS coordinates in kilometers.
    """
    R = 6371.0 # Earth's radius in km
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2)**2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


router = APIRouter(prefix="/delivery", tags=["Delivery & Rider Operations"])


def require_delivery_or_admin(current_user: dict) -> dict:
    role = current_user.get("role")
    if role not in ["DELIVERY", "ADMIN"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden: Delivery or Admin role required")
    return current_user


@router.get("/wallet")
async def get_rider_wallet(
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Get real-time rider wallet info, cash capacity limits, today's summary (IST), and recent deposits.
    """
    require_delivery_or_admin(current_user)
    user_id = current_user.get("id") or current_user.get("sub")

    # Use IST midnight (matching /api/admin/rider-cash) so Rider and Admin totals align
    ist = timezone(timedelta(hours=5, minutes=30))
    now_ist = datetime.now(ist)
    today_start_ist = datetime.combine(now_ist.date(), time.min, tzinfo=ist)
    today_start = today_start_ist.astimezone(timezone.utc).replace(tzinfo=None)

    # Ensure wallet exists
    wallet_stmt = select(RiderWallet).where(RiderWallet.userId == user_id)
    wallet_res = await db.execute(wallet_stmt)
    wallet = wallet_res.scalars().first()

    if not wallet:
        wallet = RiderWallet(
            id=f"rw_{user_id}",
            userId=user_id,
            cashInHand=0.0,
            cashLimit=2000.0,
            totalCollected=0.0,
            totalDeposited=0.0
        )
        db.add(wallet)
        await db.commit()
        await db.refresh(wallet)

    # Fetch all of today's delivered orders for this rider (IST day)
    today_stmt = select(Order).where(
        Order.deliveryUserId == user_id,
        Order.status == OrderStatus.DELIVERED,
        func.coalesce(Order.deliveredAt, Order.createdAt) >= today_start
    ).order_by(desc(func.coalesce(Order.deliveredAt, Order.createdAt)))
    today_res = await db.execute(today_stmt)
    today_orders = today_res.scalars().all()

    today_cod_orders = [o for o in today_orders if o.paymentMethod == PaymentMethod.COD]
    today_online_orders = [o for o in today_orders if o.paymentMethod != PaymentMethod.COD]

    total_amount = sum(float(o.total or 0.0) for o in today_orders)
    cash_amount = sum(float(o.total or 0.0) for o in today_cod_orders)
    online_amount = sum(float(o.total or 0.0) for o in today_online_orders)

    # Fetch recent cash deposits
    dep_stmt = select(CashDepositTransaction).options(selectinload(CashDepositTransaction.admin)).where(
        CashDepositTransaction.riderId == user_id
    ).order_by(desc(CashDepositTransaction.createdAt)).limit(10)
    dep_res = await db.execute(dep_stmt)
    recent_deposits = dep_res.scalars().all()

    is_locked = wallet.cashInHand >= wallet.cashLimit
    is_warning = wallet.cashInHand >= wallet.cashLimit * 0.75

    def _to_utc_iso(dt: Optional[datetime]) -> Optional[str]:
        if not dt:
            return None
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

    def _serialize_order(o: Order) -> Dict[str, Any]:
        return {
            "id": o.id,
            "readableId": o.readableId,
            "total": float(o.total or 0.0),
            "paymentMethod": o.paymentMethod.value if o.paymentMethod else "COD",
            "paymentStatus": o.paymentStatus.value if o.paymentStatus else "PENDING",
            "deliveredAt": _to_utc_iso(o.deliveredAt),
            "createdAt": _to_utc_iso(o.createdAt),
            "cashSettledToAdmin": o.cashSettledToAdmin,
            "shopName": o.shopName,
        }

    return {
        "wallet": {
            "cashInHand": float(wallet.cashInHand),
            "cashLimit": float(wallet.cashLimit),
            "totalCollected": float(wallet.totalCollected),
            "totalDeposited": float(wallet.totalDeposited),
            "isLocked": is_locked,
            "isWarning": is_warning,
            "remainingLimit": max(0.0, float(wallet.cashLimit - wallet.cashInHand)),
            "totalOrdersCount": len(today_orders),
            "totalOrdersAmount": float(total_amount),
            "onlineCount": len(today_online_orders),
            "onlineAmount": float(online_amount),
            "cashCount": len(today_cod_orders),
            "cashAmount": float(cash_amount),
        },
        "summary": {
            "totalCount": len(today_orders),
            "totalAmount": float(total_amount),
            "onlineCount": len(today_online_orders),
            "onlineAmount": float(online_amount),
            "cashCount": len(today_cod_orders),
            "cashAmount": float(cash_amount),
        },
        "todayOrders": [_serialize_order(o) for o in today_orders],
        "todayCodOrders": [_serialize_order(o) for o in today_cod_orders],
        "recentDeposits": [
            {
                "id": d.id,
                "amount": float(d.amount),
                "adminName": d.admin.name if d.admin else "Admin",
                "notes": d.notes,
                "createdAt": _to_utc_iso(d.createdAt)
            } for d in recent_deposits
        ]
    }


@router.get("/orders")
async def get_delivery_orders(
    storeId: Optional[str] = Query(None),
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Get active delivery orders to process (returns flat list matching Next.js).
    Scoped to assigned dark store hub if provided.
    """
    require_delivery_or_admin(current_user)
    user_id = current_user.get("id") or current_user.get("sub")
    user_role = str(current_user.get("role", "")).upper()
    is_admin = user_role in ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"]
    assigned_store_id = current_user.get("assignedStoreId")

    # Delivery riders are strictly restricted to their assigned dark store hub
    if user_role == "DELIVERY" and not is_admin:
        if not assigned_store_id:
            return []
        effective_store_id = assigned_store_id
    else:
        effective_store_id = storeId or assigned_store_id

    today_start = datetime.combine(datetime.now(timezone.utc).date(), time.min)

    # Filter matching status criteria
    status_filters = [
        and_(
            Order.status.in_([OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PACKED]),
            or_(Order.deliveryUserId.is_(None), Order.deliveryUserId == "", Order.deliveryUserId == user_id)
        ),
        and_(
            Order.status == OrderStatus.SHIPPED,
            or_(Order.deliveryUserId == user_id, Order.deliveryUserId.is_(None), Order.deliveryUserId == "")
        ),
        and_(
            Order.status == OrderStatus.DELIVERED,
            Order.deliveryUserId == user_id,
            or_(Order.deliveredAt >= today_start, Order.updatedAt >= today_start, Order.createdAt >= today_start)
        )
    ]

    stmt = select(Order).options(
        selectinload(Order.items).selectinload(OrderItem.product),
        selectinload(Order.address),
        selectinload(Order.user)
    ).where(
        or_(Order.deliveryMethod == "DELIVERY", Order.deliveryMethod == None),
        or_(*status_filters)
    )

    if effective_store_id and effective_store_id != "all":
        stmt = stmt.where(Order.storeId == effective_store_id)

    stmt = stmt.order_by(Order.createdAt.desc())

    res = await db.execute(stmt)
    orders = res.scalars().all()

    if not orders:
        return []

    # Companion orders sharing combinedId
    combined_ids = list(set([o.combinedId for o in orders if o.combinedId]))
    companion_orders = []
    if combined_ids:
        comp_stmt = select(Order).options(
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.address),
            selectinload(Order.user)
        ).where(Order.combinedId.in_(combined_ids))
        comp_res = await db.execute(comp_stmt)
        companion_orders = comp_res.scalars().all()

    # ─── Smart Rider Batching Engine (2 Orders within 800m-1.5km) ───
    unassigned_pickup_orders = [
        o for o in orders
        if (not o.deliveryUserId or o.deliveryUserId == "") and
        o.status in [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PACKED]
    ]

    batch_map = {}
    paired = set()
    for i in range(len(unassigned_pickup_orders)):
        o1 = unassigned_pickup_orders[i]
        if o1.id in paired:
            continue
        lat1 = (o1.address.lat if o1.address else None) or o1.deliveryLat
        lng1 = (o1.address.lng if o1.address else None) or o1.deliveryLng
        if lat1 is None or lng1 is None:
            continue

        best_partner = None
        min_dist = float("inf")
        for j in range(i + 1, len(unassigned_pickup_orders)):
            o2 = unassigned_pickup_orders[j]
            if o2.id in paired:
                continue
            if o1.storeId != o2.storeId:
                continue
            # Sibling orders of the same combined checkout or same customer must NOT be batched together
            if o1.combinedId and o2.combinedId and o1.combinedId == o2.combinedId:
                continue
            if o1.userId and o2.userId and o1.userId == o2.userId:
                continue

            lat2 = (o2.address.lat if o2.address else None) or o2.deliveryLat
            lng2 = (o2.address.lng if o2.address else None) or o2.deliveryLng
            if lat2 is None or lng2 is None:
                continue

            dist = haversine_km(lat1, lng1, lat2, lng2)
            if dist <= 1.5 and dist < min_dist:
                min_dist = dist
                best_partner = o2

        if best_partner is not None:
            batch_id = f"batch_{o1.id}_{best_partner.id}"
            paired.add(o1.id)
            paired.add(best_partner.id)
            dist_meters = int(min_dist * 1000)

            batch_map[o1.id] = {
                "isBatch": True,
                "batchGroupId": batch_id,
                "partnerOrderId": best_partner.id,
                "partnerOrderReadableId": best_partner.readableId or best_partner.id,
                "partnerCustomerName": best_partner.user.name if best_partner.user else "Customer",
                "bonusEarning": 12.0,
                "distanceBetweenDropsMeters": dist_meters,
                "stopIndex": 1,
                "totalStops": 2,
            }
            batch_map[best_partner.id] = {
                "isBatch": True,
                "batchGroupId": batch_id,
                "partnerOrderId": o1.id,
                "partnerOrderReadableId": o1.readableId or o1.id,
                "partnerCustomerName": o1.user.name if o1.user else "Customer",
                "bonusEarning": 12.0,
                "distanceBetweenDropsMeters": dist_meters,
                "stopIndex": 2,
                "totalStops": 2,
            }

    # Also compute batching for orders assigned to the same rider (Out For Delivery / Active)
    assigned_groups = {}
    for o in orders:
        if o.deliveryUserId and o.status in [OrderStatus.SHIPPED, OrderStatus.PACKED, OrderStatus.CONFIRMED]:
            assigned_groups.setdefault(o.deliveryUserId, []).append(o)

    for rider_id, r_orders in assigned_groups.items():
        if len(r_orders) >= 2:
            for i in range(len(r_orders)):
                o1 = r_orders[i]
                if o1.id in paired:
                    continue
                lat1 = (o1.address.lat if o1.address else None) or o1.deliveryLat
                lng1 = (o1.address.lng if o1.address else None) or o1.deliveryLng
                if lat1 is None or lng1 is None:
                    continue

                best_partner = None
                min_dist = float("inf")
                for j in range(i + 1, len(r_orders)):
                    o2 = r_orders[j]
                    if o2.id in paired:
                        continue
                    # Sibling orders of the same combined checkout or same customer must NOT be batched together
                    if o1.combinedId and o2.combinedId and o1.combinedId == o2.combinedId:
                        continue
                    if o1.userId and o2.userId and o1.userId == o2.userId:
                        continue
                    lat2 = (o2.address.lat if o2.address else None) or o2.deliveryLat
                    lng2 = (o2.address.lng if o2.address else None) or o2.deliveryLng
                    if lat2 is None or lng2 is None:
                        continue
                    dist = haversine_km(lat1, lng1, lat2, lng2)
                    if dist < min_dist:
                        min_dist = dist
                        best_partner = o2

                if best_partner is not None:
                    batch_id = f"batch_{o1.id}_{best_partner.id}"
                    paired.add(o1.id)
                    paired.add(best_partner.id)
                    dist_meters = int(min_dist * 1000)

                    batch_map[o1.id] = {
                        "isBatch": True,
                        "batchGroupId": batch_id,
                        "partnerOrderId": best_partner.id,
                        "partnerOrderReadableId": best_partner.readableId or best_partner.id,
                        "partnerCustomerName": best_partner.user.name if best_partner.user else "Customer",
                        "bonusEarning": 12.0,
                        "distanceBetweenDropsMeters": dist_meters,
                        "stopIndex": 1,
                        "totalStops": 2,
                    }
                    batch_map[best_partner.id] = {
                        "isBatch": True,
                        "batchGroupId": batch_id,
                        "partnerOrderId": o1.id,
                        "partnerOrderReadableId": o1.readableId or o1.id,
                        "partnerCustomerName": o1.user.name if o1.user else "Customer",
                        "bonusEarning": 12.0,
                        "distanceBetweenDropsMeters": dist_meters,
                        "stopIndex": 2,
                        "totalStops": 2,
                    }

    result = []
    for o in orders:
        companion_data = None
        if o.combinedId:
            matching = next((c for c in companion_orders if c.combinedId == o.combinedId and c.id != o.id), None)
            if matching:
                companion_data = {
                    "id": matching.id,
                    "readableId": matching.readableId,
                    "combinedId": matching.combinedId,
                    "restaurantId": matching.restaurantId,
                    "shopName": matching.shopName,
                    "status": matching.status.value if hasattr(matching.status, "value") else str(matching.status),
                    "total": float(matching.total),
                    "items": [
                        {
                            "id": i.id,
                            "productId": i.productId,
                            "name": i.name,
                            "quantity": i.quantity,
                            "price": float(i.price) if hasattr(i, "price") and i.price is not None else 0.0,
                            "imageUrl": i.imageUrl or (i.product.imageUrl if i.product else None),
                            "selectedVariant": getattr(i, "selectedVariant", None),
                            "unit": (i.product.unit if i.product and i.product.unit else None) or getattr(i, "selectedVariant", None)
                        } for i in matching.items
                    ]
                }

        result.append({
            "id": o.id,
            "readableId": o.readableId,
            "combinedId": o.combinedId,
            "restaurantId": o.restaurantId,
            "storeId": o.storeId,
            "orderType": o.orderType.value if hasattr(o.orderType, "value") else str(o.orderType),
            "userId": o.userId,
            "addressId": o.addressId,
            "status": o.status.value if hasattr(o.status, "value") else str(o.status),
            "subtotal": float(o.subtotal),
            "discount": float(o.discount),
            "deliveryFee": float(o.deliveryFee),
            "taxes": float(o.taxes),
            "miscFee": float(o.miscFee),
            "total": float(o.total),
            "paymentMethod": o.paymentMethod.value if hasattr(o.paymentMethod, "value") else str(o.paymentMethod),
            "paymentStatus": o.paymentStatus.value if hasattr(o.paymentStatus, "value") else str(o.paymentStatus),
            "estimatedDelivery": o.estimatedDelivery.isoformat() if o.estimatedDelivery else None,
            "createdAt": o.createdAt.isoformat() if o.createdAt else None,
            "shopName": o.shopName,
            "deliveryUserId": o.deliveryUserId,
            "notes": o.notes,
            "confirmedAt": o.confirmedAt.isoformat() if o.confirmedAt else None,
            "packedAt": o.packedAt.isoformat() if o.packedAt else None,
            "shippedAt": o.shippedAt.isoformat() if o.shippedAt else None,
            "deliveredAt": o.deliveredAt.isoformat() if o.deliveredAt else None,
            "deliveryLat": o.deliveryLat,
            "deliveryLng": o.deliveryLng,
            "items": [
                {
                    "id": i.id,
                    "productId": i.productId,
                    "name": i.name,
                    "price": float(i.price),
                    "quantity": i.quantity,
                    "imageUrl": i.imageUrl or (i.product.imageUrl if i.product else None),
                    "selectedVariant": getattr(i, "selectedVariant", None),
                    "unit": (i.product.unit if i.product and i.product.unit else None) or getattr(i, "selectedVariant", None)
                } for i in o.items
            ],
            "user": {"name": o.user.name or "Customer", "phone": o.user.phone} if o.user else {"name": "Customer", "phone": None},
            "address": {
                "id": o.address.id,
                "label": o.address.label,
                "houseNo": o.address.houseNo,
                "street": o.address.street,
                "area": o.address.area,
                "city": o.address.city,
                "pincode": o.address.pincode,
                "phone": o.address.phone,
                "lat": o.address.lat,
                "lng": o.address.lng,
            } if o.address else None,
            "companionOrder": companion_data,
            "batch": batch_map.get(o.id)
        })

    return result


def _crop_razorpay_qr_to_data_url(image_bytes: bytes) -> str:
    """
    Extracts ONLY the crisp black-and-white QR matrix from Razorpay's tall branded standee PNG
    using Pillow + numpy, returning a clean data:image/png;base64,... with white quiet zone.
    Falls back to empty string if a valid square QR matrix cannot be isolated.
    """
    if not image_bytes:
        return ""
    try:
        import base64
        from io import BytesIO
        import numpy as np
        from PIL import Image

        img = Image.open(BytesIO(image_bytes)).convert("RGB")
        rgb = np.asarray(img)
        h, w, _ = rgb.shape
        if h < 120 or w < 120:
            return ""

        # Pure black QR modules (excludes blue Razorpay header, gray text, and colored UPI icons)
        black = (rgb[:, :, 0] < 45) & (rgb[:, :, 1] < 45) & (rgb[:, :, 2] < 45)
        row_has_qr = black.sum(axis=1) > max(12, int(w * 0.08))

        # Group contiguous vertical bands allowing small internal white gaps inside QR rows
        max_gap = max(8, int(h * 0.015))
        bands = []
        in_band = False
        start_y = 0
        last_true = 0
        for y in range(h):
            if row_has_qr[y]:
                if not in_band:
                    start_y = y
                    in_band = True
                last_true = y
            elif in_band and (y - last_true) > max_gap:
                bands.append((start_y, last_true))
                in_band = False
        if in_band:
            bands.append((start_y, last_true))

        best_box = None
        best_area = 0
        for y0, y1 in bands:
            band_h = y1 - y0 + 1
            if band_h < int(h * 0.16):
                continue
            sub = black[y0:y1 + 1, :]
            col_has_qr = sub.sum(axis=0) > max(8, int(band_h * 0.08))
            xs = np.where(col_has_qr)[0]
            if xs.size == 0:
                continue
            x0, x1 = int(xs[0]), int(xs[-1])
            band_w = x1 - x0 + 1
            if band_w < int(w * 0.22):
                continue
            ratio = band_w / float(band_h)
            if not (0.82 <= ratio <= 1.22):
                continue
            density = float(sub[:, x0:x1 + 1].mean())
            if not (0.16 <= density <= 0.75):
                continue
            area = band_w * band_h
            if area > best_area:
                best_area = area
                best_box = (x0, y0, x1 + 1, y1 + 1)

        if not best_box:
            return ""

        cropped = img.crop(best_box)
        cw, ch = cropped.size
        side = max(cw, ch)
        pad = max(18, int(side * 0.06))
        canvas_size = side + (pad * 2)
        canvas = Image.new("RGB", (canvas_size, canvas_size), (255, 255, 255))
        canvas.paste(cropped, ((canvas_size - cw) // 2, (canvas_size - ch) // 2))

        if canvas_size != 420:
            canvas = canvas.resize((420, 420), Image.Resampling.NEAREST)

        out = BytesIO()
        canvas.save(out, format="PNG", optimize=True)
        b64 = base64.b64encode(out.getvalue()).decode("ascii")
        return f"data:image/png;base64,{b64}"
    except Exception:
        return ""


async def _check_razorpay_qr_paid_fast(qr_id: str, auth: tuple) -> tuple:
    """
    Parallel Razorpay check hitting /payments and /qr_codes/{qr_id} simultaneously.
    /payments reflects authorized/captured UPI payments 3-6 seconds faster than /qr_codes status.
    Returns (is_paid: bool, payment_id: str).
    """
    import asyncio
    import httpx

    if not qr_id:
        return False, ""

    async with httpx.AsyncClient(timeout=3.5) as client:
        async def _get_payments():
            try:
                return await client.get(f"https://api.razorpay.com/v1/payments/qr_codes/{qr_id}/payments", auth=auth)
            except Exception:
                return None

        async def _get_qr_state():
            try:
                return await client.get(f"https://api.razorpay.com/v1/payments/qr_codes/{qr_id}", auth=auth)
            except Exception:
                return None

        pay_resp, chk_resp = await asyncio.gather(_get_payments(), _get_qr_state())

        if pay_resp is not None and pay_resp.status_code == 200:
            items = (pay_resp.json() or {}).get("items") or []
            for p_item in items:
                if p_item.get("status") in ("captured", "authorized"):
                    return True, str(p_item.get("id") or qr_id)

        if chk_resp is not None and chk_resp.status_code == 200:
            qr_state = chk_resp.json() or {}
            if (
                (qr_state.get("status") == "closed" and qr_state.get("close_reason") == "paid")
                or ((qr_state.get("payments_count_received") or 0) > 0)
                or ((qr_state.get("payments_amount_received") or 0) > 0)
            ):
                return True, qr_id

    return False, ""


async def _broadcast_doorstep_payment_received(all_orders: list, total_amount: float, payment_id: str, companions_exist: bool) -> None:
    try:
        from utils.supabase_broadcast import broadcast_supabase_realtime
        sub_order_ids = [o.id for o in all_orders]
        for o in all_orders:
            topics = ["orders", f"order:{o.id}", f"order-payment-{o.id}"]
            if o.readableId:
                topics.append(f"order-payment-{o.readableId}")
            if o.deliveryUserId:
                topics.append(f"rider_{o.deliveryUserId}")
            await broadcast_supabase_realtime(
                topics=topics,
                event="PAYMENT_RECEIVED",
                payload={
                    "orderId": o.id,
                    "paymentStatus": "PAID",
                    "paymentMethod": "ONLINE",
                    "paymentId": payment_id,
                    "amount": total_amount,
                    "isCombined": companions_exist,
                    "subOrderIds": sub_order_ids,
                },
            )
    except Exception:
        pass


async def _get_or_create_razorpay_doorstep_qr(
    order_id: str,
    base_display: str,
    total_amount: float,
    combined_id: Optional[str],
    sub_order_ids: List[str],
    key_id: Optional[str] = None,
    key_secret: Optional[str] = None,
    customer_name: Optional[str] = None,
    customer_phone: Optional[str] = None,
    rider_name: Optional[str] = None,
    rider_phone: Optional[str] = None
) -> Dict[str, Any]:
    """
    Creates or reuses cached single-use Razorpay Dynamic UPI QR code with locked order amount,
    cropping away the bulky Razorpay standee poster into a crisp pure QR image.
    """
    import os
    import httpx
    import logging
    from config import settings
    from utils.cache import get_cache, set_cache

    log = logging.getLogger("delivery")

    resolved_key_id = (key_id or os.getenv("RAZORPAY_KEY_ID") or getattr(settings, "RAZORPAY_KEY_ID", None) or "").strip()
    resolved_key_secret = (key_secret or os.getenv("RAZORPAY_KEY_SECRET") or getattr(settings, "RAZORPAY_KEY_SECRET", None) or "").strip()

    if not resolved_key_id or not resolved_key_secret:
        log.warning("Razorpay credentials missing for doorstep QR")
        return {}

    amount_paise = int(round(total_amount * 100))
    if amount_paise <= 0:
        log.warning(f"Invalid amount for doorstep QR: {total_amount}")
        return {}

    clean_rider_tag = (rider_name or "norider").replace(" ", "_")[:20]
    cache_key = f"rzp_doorstep_qr_v5:{order_id}:{amount_paise}:{clean_rider_tag}"
    try:
        cached = await get_cache(cache_key)
        if cached and isinstance(cached, dict) and cached.get("image_url"):
            return cached
    except Exception:
        pass

    auth = (resolved_key_id, resolved_key_secret)
    headers = {"Content-Type": "application/json"}
    payload = {
        "type": "upi_qr",
        "name": "FastMinute",
        "usage": "single_use",
        "fixed_amount": True,
        "payment_amount": amount_paise,
        "description": f"FastMinute #{base_display} • Rider: {rider_name}"[:40] if rider_name else f"FastMinute Order #{base_display}"[:40],
        "notes": {
            "order_id": str(order_id)[:40],
            "readable_id": str(base_display)[:40],
            "combined_id": str(combined_id or "")[:40],
            "sub_order_ids": ",".join(sub_order_ids)[:100] if sub_order_ids else "",
            "customer_name": str(customer_name or "")[:40],
            "customer_phone": str(customer_phone or "")[:15],
            "rider_name": str(rider_name or "")[:40],
            "rider_phone": str(rider_phone or "")[:15],
            "purpose": "doorstep_delivery"
        }
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            # Attach Razorpay customer_id so Razorpay receipts & dashboard show customer name/phone instead of <nil>
            digits10 = "".join(c for c in str(customer_phone or "") if c.isdigit())[-10:]
            if len(digits10) == 10:
                cust_cache_key = f"rzp_cust_id:{digits10}"
                rzp_cust_id = None
                try:
                    cached_cust = await get_cache(cust_cache_key)
                    if cached_cust and isinstance(cached_cust, str):
                        rzp_cust_id = cached_cust
                except Exception:
                    pass
                if not rzp_cust_id:
                    try:
                        c_resp = await client.post(
                            "https://api.razorpay.com/v1/customers",
                            auth=auth,
                            headers=headers,
                            json={
                                "name": (customer_name or "FastMinute Customer").strip()[:50] or "FastMinute Customer",
                                "contact": f"+91{digits10}",
                                "fail_existing": "0",
                            },
                            timeout=3.0,
                        )
                        if c_resp.status_code in (200, 201):
                            rzp_cust_id = str(c_resp.json().get("id") or "").strip() or None
                            if rzp_cust_id:
                                try:
                                    await set_cache(cust_cache_key, rzp_cust_id, ttl=86400)
                                except Exception:
                                    pass
                    except Exception as cust_err:
                        log.debug(f"Razorpay customer lookup skipped: {cust_err}")
                if rzp_cust_id:
                    payload["customer_id"] = rzp_cust_id

            resp = await client.post(
                "https://api.razorpay.com/v1/payments/qr_codes",
                auth=auth,
                headers=headers,
                json=payload
            )
            if resp.status_code >= 400 and "customer_id" in payload:
                payload.pop("customer_id", None)
                resp = await client.post(
                    "https://api.razorpay.com/v1/payments/qr_codes",
                    auth=auth,
                    headers=headers,
                    json=payload
                )
            if resp.status_code in (200, 201):
                data = resp.json()
                qr_id = str(data.get("id") or "")
                official_qr_url = data.get("image_url") or ""
                cropped_data_url = ""

                if official_qr_url:
                    try:
                        img_resp = await client.get(official_qr_url, timeout=5.0)
                        if img_resp.status_code == 200 and img_resp.content:
                            cropped_data_url = _crop_razorpay_qr_to_data_url(img_resp.content)
                    except Exception as crop_err:
                        log.warning(f"Failed to crop Razorpay QR standee: {crop_err}")

                qr_info = {
                    "id": qr_id,
                    "image_url": cropped_data_url or official_qr_url,
                    "standee_url": official_qr_url,
                    "cropped_qr": cropped_data_url,
                    "status": data.get("status")
                }
                log.info(f"✅ Created Official Razorpay Doorstep QR {data.get('id')} for Order #{base_display} (₹{total_amount}, cropped={bool(cropped_data_url)})")
                try:
                    await set_cache(cache_key, qr_info, ttl=1800)
                    if qr_id:
                        await set_cache(f"rzp_doorstep_qr_id:{order_id}", qr_id, ttl=1800)
                except Exception:
                    pass
                return qr_info
            else:
                log.warning(f"Razorpay QR API non-200: {resp.status_code} - {resp.text}")
    except Exception as e:
        log.warning(f"Error creating Razorpay doorstep QR: {e}")

    return {}


@router.get("/orders/{id}/qr")
async def get_doorstep_qr(
    id: str,
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Generate dynamic UPI payment Intent QR URL for doorstep collections.
    Supports both Razorpay Dynamic QR (locked amount + instant verification)
    and Normal Direct UPI QR (fallback).
    """
    require_delivery_or_admin(current_user)

    from sqlalchemy.orm import joinedload
    stmt = (
        select(Order)
        .options(joinedload(Order.user), joinedload(Order.address), joinedload(Order.deliveryUser))
        .where(or_(Order.id == id, Order.readableId == id))
    )
    res = await db.execute(stmt)
    order = res.scalars().first()

    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    cust_name = ""
    cust_phone = ""
    if order.user:
        cust_name = str(order.user.name or "").strip()
        cust_phone = str(order.user.phone or "").strip()
    if not cust_phone and order.address:
        cust_name = cust_name or str(order.address.name or "").strip()
        cust_phone = str(order.address.phone or "").strip()

    # Detect assigned delivery rider details for Razorpay notes attribution
    rider_name = ""
    rider_phone = ""
    if order.deliveryUser:
        rider_name = str(order.deliveryUser.name or "").strip()
        rider_phone = str(order.deliveryUser.phone or "").strip()
    elif order.deliveryUserId:
        r_u_stmt = select(User).where(User.id == order.deliveryUserId)
        r_u_res = await db.execute(r_u_stmt)
        r_user = r_u_res.scalars().first()
        if r_user:
            rider_name = str(r_user.name or "").strip()
            rider_phone = str(r_user.phone or "").strip()
    if not rider_name and current_user.get("role") == "DELIVERY":
        rider_name = str(current_user.get("name") or "").strip()
        rider_phone = str(current_user.get("phone") or "").strip()

    # Detect companion orders if this is part of a combined order (e.g. Grocery + Restaurant)
    companions = []
    if order.combinedId:
        c_stmt = select(Order).where(
            Order.combinedId == order.combinedId,
            Order.id != order.id,
            Order.status != OrderStatus.CANCELLED
        )
        c_res = await db.execute(c_stmt)
        companions = c_res.scalars().all()
    elif order.readableId and ("-G" in order.readableId or "-R" in order.readableId):
        base_readable = re.sub(r'-[GR\d]+$', '', order.readableId)
        if base_readable:
            base_stmt = select(Order).where(
                Order.readableId.like(f"{base_readable}-%"),
                Order.id != order.id,
                Order.status != OrderStatus.CANCELLED
            )
            c_res = await db.execute(base_stmt)
            companions = c_res.scalars().all()

    all_orders = [order] + list(companions)
    # Total to collect is the sum of all orders in this combined group that are not yet paid
    unpaid_orders = [o for o in all_orders if o.paymentStatus != PaymentStatus.PAID]
    orders_to_charge = unpaid_orders if unpaid_orders else all_orders
    total_amount = sum(float(o.total or 0.0) for o in orders_to_charge)

    # Resolve store-scoped UPI VPA and Razorpay credentials from DB StoreSetting
    store_prefix = f"store:{order.storeId}:" if order.storeId else ""
    setting_keys = [
        f"{store_prefix}store_upi_vpa", "store_upi_vpa",
        "razorpay_key_id", "razorpay_key_secret"
    ]
    s_stmt = select(StoreSetting).where(StoreSetting.key.in_(setting_keys))
    s_res = await db.execute(s_stmt)
    s_map = {s.key: s.value for s in s_res.scalars().all()}
    upi_vpa = (s_map.get(f"{store_prefix}store_upi_vpa") or s_map.get("store_upi_vpa") or "").strip()
    if not upi_vpa:
        upi_vpa = "7054470303-2@ibl"

    db_rzp_key = (s_map.get("razorpay_key_id") or "").strip()
    db_rzp_sec = (s_map.get("razorpay_key_secret") or "").strip()

    base_display = str(order.readableId or "").split("-")[0] or order.readableId or order.id[:8]
    payee_name = urllib.parse.quote("FastMinute")
    note = urllib.parse.quote(f"Payment for Order #{base_display}")
    amount = f"{total_amount:.2f}"
    tr = f"FM{base_display}"

    # 1. Normal Direct UPI URI (Fallback)
    upi_uri = f"upi://pay?pa={upi_vpa}&pn={payee_name}&am={amount}&cu=INR&tn={note}&tr={tr}"
    direct_upi_qr_url = f"https://api.qrserver.com/v1/create-qr-code/?size=280x280&data={urllib.parse.quote(upi_uri)}"

    # 2. Dynamic Razorpay QR Generation (Fraud-Proof with Locked Amount)
    sub_order_ids = [o.id for o in all_orders]
    rzp_qr_info = await _get_or_create_razorpay_doorstep_qr(
        order_id=order.id,
        base_display=str(base_display),
        total_amount=total_amount,
        combined_id=order.combinedId,
        sub_order_ids=sub_order_ids,
        key_id=db_rzp_key,
        key_secret=db_rzp_sec,
        customer_name=cust_name,
        customer_phone=cust_phone,
        rider_name=rider_name,
        rider_phone=rider_phone
    )

    # 3. Active In-Flight Verification: Parallel check on Razorpay /payments + /qr_codes
    if order.paymentStatus != PaymentStatus.PAID and rzp_qr_info.get("id"):
        qr_id = rzp_qr_info.get("id")
        try:
            import os
            from config import settings
            rzp_key = (os.getenv("RAZORPAY_KEY_ID") or db_rzp_key or getattr(settings, "RAZORPAY_KEY_ID", None) or "").strip()
            rzp_sec = (os.getenv("RAZORPAY_KEY_SECRET") or db_rzp_sec or getattr(settings, "RAZORPAY_KEY_SECRET", None) or "").strip()
            if rzp_key and rzp_sec:
                is_paid, pay_id = await _check_razorpay_qr_paid_fast(qr_id, (rzp_key, rzp_sec))
                if is_paid:
                    ref_text = f"Doorstep Razorpay QR Paid ({pay_id or qr_id})"
                    for o in all_orders:
                        o.paymentMethod = PaymentMethod.ONLINE
                        o.paymentStatus = PaymentStatus.PAID
                        o.notes = f"{o.notes} | {ref_text}" if o.notes else ref_text
                    await db.commit()
                    for o in all_orders:
                        await db.refresh(o)
                    await _broadcast_doorstep_payment_received(all_orders, total_amount, pay_id or qr_id, bool(companions))
        except Exception:
            pass

    razorpay_qr_url = rzp_qr_info.get("image_url") or ""
    razorpay_qr_id = rzp_qr_info.get("id") or ""
    standee_qr_url = rzp_qr_info.get("standee_url") or razorpay_qr_url
    active_qr_url = razorpay_qr_url if razorpay_qr_url else direct_upi_qr_url

    return {
        "orderId": order.id,
        "readableId": base_display if companions else order.readableId,
        "amount": round(total_amount, 2),
        "combinedTotal": round(total_amount, 2),
        "isCombined": bool(companions),
        "companionCount": len(companions),
        "subOrderIds": sub_order_ids,
        "razorpayQrUrl": razorpay_qr_url,
        "razorpayQrId": razorpay_qr_id,
        "standeeQrUrl": standee_qr_url,
        "isCroppedQr": bool(rzp_qr_info.get("cropped_qr")),
        "qrImageUrl": active_qr_url,
        "directUpiQrUrl": direct_upi_qr_url,
        "cashfreeQrUrl": razorpay_qr_url,
        "upiVpa": upi_vpa,
        "upiUri": rzp_qr_info.get("upi_uri") or upi_uri,
        "paymentStatus": order.paymentStatus.value,
        "paymentMethod": order.paymentMethod.value,
        "gateway": "razorpay" if razorpay_qr_url else "direct_upi",
        "riderName": rider_name,
        "riderPhone": rider_phone
    }


@router.get("/orders/{id}/qr-status")
async def get_doorstep_qr_status(
    id: str,
    qrId: Optional[str] = Query(None),
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Ultra-lightweight doorstep QR payment verification endpoint (<20ms on DB hit,
    parallel Razorpay /payments + /qr_codes check on pending).
    Used by Rider APK polling & 'Verify Now' button so full QR generation is never re-run.
    """
    require_delivery_or_admin(current_user)

    # Fast-path PK lookup (avoids OR scan on every 1.5s doorstep QR poll)
    res = await db.execute(select(Order).where(Order.id == id))
    order = res.scalars().first()
    if not order:
        res = await db.execute(select(Order).where(Order.readableId == id))
        order = res.scalars().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.paymentStatus == PaymentStatus.PAID and order.paymentMethod != PaymentMethod.COD:
        return {
            "orderId": order.id,
            "paymentStatus": "PAID",
            "paymentMethod": order.paymentMethod.value,
            "paid": True,
        }

    resolved_qr_id = (qrId or "").strip()
    if not resolved_qr_id:
        try:
            from utils.cache import get_cache
            cached_id = await get_cache(f"rzp_doorstep_qr_id:{order.id}")
            if cached_id:
                resolved_qr_id = str(cached_id).strip()
        except Exception:
            pass

    if not resolved_qr_id:
        return {
            "orderId": order.id,
            "paymentStatus": order.paymentStatus.value,
            "paid": False,
        }

    import os
    from config import settings
    rzp_key = (os.getenv("RAZORPAY_KEY_ID") or getattr(settings, "RAZORPAY_KEY_ID", None) or "").strip()
    rzp_sec = (os.getenv("RAZORPAY_KEY_SECRET") or getattr(settings, "RAZORPAY_KEY_SECRET", None) or "").strip()
    if not rzp_key or not rzp_sec:
        s_res = await db.execute(select(StoreSetting).where(StoreSetting.key.in_(["razorpay_key_id", "razorpay_key_secret"])))
        s_map = {s.key: s.value for s in s_res.scalars().all()}
        rzp_key = rzp_key or (s_map.get("razorpay_key_id") or "").strip()
        rzp_sec = rzp_sec or (s_map.get("razorpay_key_secret") or "").strip()

    if not rzp_key or not rzp_sec:
        return {
            "orderId": order.id,
            "paymentStatus": order.paymentStatus.value,
            "paid": False,
        }

    is_paid, pay_id = await _check_razorpay_qr_paid_fast(resolved_qr_id, (rzp_key, rzp_sec))
    if not is_paid:
        return {
            "orderId": order.id,
            "paymentStatus": order.paymentStatus.value,
            "paid": False,
        }

    # Fetch companion orders if combined
    companions = []
    if order.combinedId:
        c_res = await db.execute(
            select(Order).where(
                Order.combinedId == order.combinedId,
                Order.id != order.id,
                Order.status != OrderStatus.CANCELLED
            )
        )
        companions = c_res.scalars().all()
    all_orders = [order] + list(companions)
    total_amount = sum(float(o.total or 0.0) for o in all_orders)

    ref_text = f"Doorstep Razorpay QR Paid ({pay_id or resolved_qr_id})"
    for o in all_orders:
        prev_was_unsettled_cod = (
            o.status == OrderStatus.DELIVERED
            and o.paymentMethod == PaymentMethod.COD
            and not o.cashSettledToAdmin
            and bool(o.deliveryUserId)
        )
        o.paymentMethod = PaymentMethod.ONLINE
        o.paymentStatus = PaymentStatus.PAID
        o.notes = f"{o.notes} | {ref_text}" if o.notes else ref_text
        if prev_was_unsettled_cod:
            w_res = await db.execute(select(RiderWallet).where(RiderWallet.userId == o.deliveryUserId))
            w_row = w_res.scalars().first()
            if w_row:
                amt = float(o.total or 0.0)
                w_row.cashInHand = max(0.0, float(w_row.cashInHand or 0.0) - amt)
                w_row.totalCollected = max(0.0, float(w_row.totalCollected or 0.0) - amt)
    await db.commit()

    await _broadcast_doorstep_payment_received(all_orders, total_amount, pay_id or resolved_qr_id, bool(companions))

    return {
        "orderId": order.id,
        "paymentStatus": "PAID",
        "paid": True,
        "paymentId": pay_id or resolved_qr_id,
    }


@router.post("/orders/{id}/qr")
async def confirm_doorstep_qr_payment(
    id: str,
    payload: Dict[str, Any] = Body(...),
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Confirm dynamic UPI payment collection for COD deliveries.
    """
    require_delivery_or_admin(current_user)
    reference_id = payload.get("referenceId")

    stmt = select(Order).where(Order.id == id)
    res = await db.execute(stmt)
    order = res.scalars().first()

    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Detect companion orders if this is part of a combined order
    companions = []
    if order.combinedId:
        c_stmt = select(Order).where(
            Order.combinedId == order.combinedId,
            Order.id != order.id,
            Order.status != OrderStatus.CANCELLED
        )
        c_res = await db.execute(c_stmt)
        companions = c_res.scalars().all()
    elif order.readableId and ("-G" in order.readableId or "-R" in order.readableId):
        base_readable = re.sub(r'-[GR\d]+$', '', order.readableId)
        if base_readable:
            base_stmt = select(Order).where(
                Order.readableId.like(f"{base_readable}-%"),
                Order.id != order.id,
                Order.status != OrderStatus.CANCELLED
            )
            c_res = await db.execute(base_stmt)
            companions = c_res.scalars().all()

    all_orders = [order] + list(companions)
    try:
        ref_text = f"Doorstep UPI Paid (Ref: {reference_id or 'QR Scan'})"
        for o in all_orders:
            o.paymentMethod = PaymentMethod.UPI
            o.paymentStatus = PaymentStatus.PAID
            o.notes = f"{o.notes} | {ref_text}" if o.notes else ref_text

        await db.commit()
        for o in all_orders:
            await db.refresh(o)

        return {
            "success": True,
            "message": "Payment converted to UPI successfully!",
            "order": {
                "id": order.id,
                "paymentMethod": order.paymentMethod.value,
                "paymentStatus": order.paymentStatus.value,
                "notes": order.notes
            }
        }
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to confirm payment: {str(e)}")


@router.get("/location")
async def get_rider_delivery_location(
    orderId: str = Query(...),
    db: AsyncSession = Depends(get_db)
):
    """
    H21 FIX: Public endpoint to get live tracking coordinates of rider, store, and customer.
    No auth required so customer tracking links work without login friction.
    Gracefully handles unassigned rider state without throwing 400.
    """
    clean_id = orderId.strip().lstrip("#")
    stmt = select(Order).options(
        selectinload(Order.address),
        selectinload(Order.restaurant)
    ).where(or_(
        Order.id == clean_id,
        Order.readableId == clean_id,
        Order.readableId.like(f"{clean_id}-%"),
        Order.id.like(f"%{clean_id}%")
    )).order_by(Order.createdAt.asc())
    res = await db.execute(stmt)
    order = res.scalars().first()

    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    rest_lat = float(order.restaurant.lat) if (order.restaurant and order.restaurant.lat is not None) else 26.1534185
    rest_lng = float(order.restaurant.lng) if (order.restaurant and order.restaurant.lng is not None) else 80.1714024
    cust_lat = float(order.address.lat) if (order.address and order.address.lat is not None) else rest_lat
    cust_lng = float(order.address.lng) if (order.address and order.address.lng is not None) else rest_lng

    target_delivery_uid = order.deliveryUserId
    order_delivery_lat = order.deliveryLat
    order_delivery_lng = order.deliveryLng

    if order.combinedId:
        if not target_delivery_uid:
            comb_uid_res = await db.execute(
                select(Order.deliveryUserId).where(
                    Order.combinedId == order.combinedId,
                    Order.deliveryUserId.isnot(None)
                )
            )
            target_delivery_uid = comb_uid_res.scalars().first()

        if not order_delivery_lat:
            comb_loc_res = await db.execute(
                select(Order.deliveryLat, Order.deliveryLng).where(
                    Order.combinedId == order.combinedId,
                    Order.deliveryLat.isnot(None)
                )
            )
            comb_loc = comb_loc_res.first()
            if comb_loc:
                order_delivery_lat = comb_loc[0]
                order_delivery_lng = comb_loc[1]

    rider = None
    if target_delivery_uid:
        r_stmt = select(User).where(User.id == target_delivery_uid)
        r_res = await db.execute(r_stmt)
        rider = r_res.scalars().first()

    lat = rider.liveLat if (rider and rider.liveLat is not None) else (order_delivery_lat or rest_lat)
    lng = rider.liveLng if (rider and rider.liveLng is not None) else (order_delivery_lng or rest_lng)

    has_rider = (rider is not None) or (order_delivery_lat is not None)
    if not has_rider and not target_delivery_uid:
        return {
            "rider": None,
            "lat": rest_lat,
            "lng": rest_lng,
            "deliveryLat": rest_lat,
            "deliveryLng": rest_lng,
            "restaurant": {"lat": rest_lat, "lng": rest_lng},
            "customer": {"lat": cust_lat, "lng": cust_lng},
            "status": order.status.value,
            "message": "Order is being prepared. Delivery partner will be assigned shortly."
        }

    return {
        "lat": float(lat),
        "lng": float(lng),
        "deliveryLat": float(lat),
        "deliveryLng": float(lng),
        "rider": {
            "name": rider.name if rider else "Delivery Partner",
            "phone": rider.phone if rider else None,
            "lat": float(lat),
            "lng": float(lng),
        },
        "restaurant": {
            "lat": rest_lat,
            "lng": rest_lng,
        },
        "customer": {
            "lat": cust_lat,
            "lng": cust_lng,
        },
        "status": order.status.value
    }


class RiderLocationUpdate(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0, description="Rider latitude (-90 to +90)")
    lng: float = Field(..., ge=-180.0, le=180.0, description="Rider longitude (-180 to +180)")
    heading: Optional[float] = Field(0.0, description="Rider bearing / heading angle in degrees (0-360)")
    speed: Optional[float] = Field(0.0, description="Rider speed in m/s or km/h")
    orderId: Optional[str] = Field(None, description="Active order ID")


@router.post("/location")
async def update_rider_live_location(
    payload: RiderLocationUpdate,
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    """
    Update rider's live tracking GPS coordinates and active order coordinates.
    Also triggers automatic 'Arriving in 2 Mins' notification when rider enters within 500m.
    Strictly validated via Pydantic V2 schema.
    """
    require_delivery_or_admin(current_user)
    user_id = current_user.get("id") or current_user.get("sub")
    lat = payload.lat
    lng = payload.lng
    order_id = payload.orderId

    try:
        stmt = select(User).where(User.id == user_id)
        res = await db.execute(stmt)
        user = res.scalars().first()

        if user:
            user.liveLat = float(lat)
            user.liveLng = float(lng)
            user.updatedAt = datetime.utcnow()

            active_order = None
            all_tracked_orders = []
            seen_order_ids = set()

            # 1. Update ALL active SHIPPED orders currently assigned to this rider (supports multi-order batches!)
            rider_shipped_res = await db.execute(
                select(Order).options(selectinload(Order.address)).where(
                    Order.deliveryUserId == user_id,
                    Order.status == OrderStatus.SHIPPED
                )
            )
            for ship_ord in rider_shipped_res.scalars().all():
                ship_ord.deliveryLat = float(lat)
                ship_ord.deliveryLng = float(lng)
                if ship_ord.id not in seen_order_ids:
                    seen_order_ids.add(ship_ord.id)
                    all_tracked_orders.append(ship_ord)

            # 2. Also update specific orderId & its combined siblings if provided
            if order_id:
                clean_oid = str(order_id).strip().lstrip("#")
                o_stmt = select(Order).options(selectinload(Order.address)).where(
                    or_(
                        Order.id == clean_oid,
                        Order.readableId == clean_oid,
                        Order.readableId.like(f"{clean_oid}-%"),
                        Order.id.like(f"%{clean_oid}%")
                    )
                )
                o_res = await db.execute(o_stmt)
                matching_orders = o_res.scalars().all()
                if matching_orders:
                    active_order = matching_orders[0]
                    for ord_item in matching_orders:
                        ord_item.deliveryLat = float(lat)
                        ord_item.deliveryLng = float(lng)
                        if ord_item.id not in seen_order_ids:
                            seen_order_ids.add(ord_item.id)
                            all_tracked_orders.append(ord_item)

                    # Update sibling orders in combined delivery
                    if active_order.combinedId:
                        comb_stmt = select(Order).where(Order.combinedId == active_order.combinedId)
                        comb_res = await db.execute(comb_stmt)
                        for sib in comb_res.scalars().all():
                            sib.deliveryLat = float(lat)
                            sib.deliveryLng = float(lng)
                            if sib.id not in seen_order_ids:
                                seen_order_ids.add(sib.id)
                                all_tracked_orders.append(sib)

            if not active_order and all_tracked_orders:
                active_order = all_tracked_orders[0]

            await db.commit()

            # Zero-latency WebSocket + Supabase Realtime broadcast across ALL active orders & aliases
            if all_tracked_orders or order_id:
                ws_channels = set()
                sb_topics = set()
                if order_id:
                    clean_oid = str(order_id).strip().lstrip("#")
                    ws_channels.add(f"order_{clean_oid}")
                    sb_topics.add(f"order-live-tracking-{clean_oid}")
                for trk_ord in all_tracked_orders:
                    if trk_ord.id:
                        ws_channels.add(f"order_{trk_ord.id}")
                        sb_topics.add(f"order-live-tracking-{trk_ord.id}")
                    if trk_ord.readableId:
                        rid_clean = str(trk_ord.readableId).strip().lstrip("#")
                        ws_channels.add(f"order_{rid_clean}")
                        sb_topics.add(f"order-live-tracking-{rid_clean}")
                        base_rid = re.sub(r'-[GR\d]+$', '', rid_clean)
                        if base_rid and base_rid != rid_clean:
                            sb_topics.add(f"order-live-tracking-{base_rid}")
                            sb_topics.add(f"order-live-tracking-FK-{base_rid}")
                    if trk_ord.combinedId:
                        ws_channels.add(f"order_{trk_ord.combinedId}")
                        sb_topics.add(f"order-live-tracking-{trk_ord.combinedId}")

                loc_payload = {
                    "event": "LOCATION_UPDATE",
                    "orderId": active_order.id if active_order else str(order_id or ""),
                    "lat": float(lat),
                    "lng": float(lng),
                    "heading": float(payload.heading or 0.0),
                    "speed": float(payload.speed or 0.0),
                    "timestamp": datetime.now(timezone.utc).isoformat()
                }
                for b_chan in ws_channels:
                    try:
                        await manager.broadcast_to_channel(b_chan, loc_payload)
                    except Exception:
                        pass

                if sb_topics:
                    try:
                        from utils.supabase_broadcast import broadcast_supabase_realtime
                        background_tasks.add_task(
                            broadcast_supabase_realtime,
                            list(sb_topics),
                            "location_update",
                            loc_payload
                        )
                    except Exception:
                        pass

            # Proximity Arrival Trigger: Notify customer when rider is <= 500m (~2 minutes away)
            target_order = active_order
            if not target_order:
                active_ship_stmt = select(Order).options(selectinload(Order.address)).where(
                    Order.deliveryUserId == user_id,
                    Order.status == OrderStatus.SHIPPED
                ).order_by(desc(Order.createdAt)).limit(1)
                active_ship_res = await db.execute(active_ship_stmt)
                target_order = active_ship_res.scalars().first()

            if target_order and target_order.status == OrderStatus.SHIPPED:
                cust_addr = target_order.address
                if not cust_addr and target_order.addressId:
                    a_stmt = select(Address).where(Address.id == target_order.addressId)
                    a_res = await db.execute(a_stmt)
                    cust_addr = a_res.scalars().first()

                if cust_addr and cust_addr.lat is not None and cust_addr.lng is not None:
                    dist_km = haversine_km(float(lat), float(lng), float(cust_addr.lat), float(cust_addr.lng))
                    if dist_km <= 0.5:
                        if target_order.id not in _arriving_soon_alerted_orders:
                            _arriving_soon_alerted_orders.add(target_order.id)
                            if len(_arriving_soon_alerted_orders) > 2000:
                                _arriving_soon_alerted_orders.pop()

                            dist_meters = max(50, int(dist_km * 1000))
                            arriving_title = "🛵 Delivery Partner Arriving in 2 Mins!"
                            arriving_body = f"Your rider is ~{dist_meters}m away! Please get ready to receive order #{target_order.readableId}."

                            if target_order.userId:
                                background_tasks.add_task(
                                    send_pwa_notification_to_user,
                                    target_order.userId,
                                    arriving_title,
                                    arriving_body,
                                    {
                                        "orderId": target_order.id,
                                        "readableId": str(target_order.readableId or ""),
                                        "status": "ARRIVING_SOON",
                                        "type": "ORDER_STATUS_UPDATE",
                                        "role": "CUSTOMER",
                                        "screen": "order-tracking",
                                        "isLiveTracking": "true",
                                    },
                                    None,
                                    cust_addr.phone if cust_addr else None
                                )

                            try:
                                await manager.broadcast_to_channel(f"order_{target_order.id}", {
                                    "event": "ARRIVING_SOON",
                                    "orderId": target_order.id,
                                    "distanceKm": dist_km,
                                    "status": "ARRIVING_SOON"
                                })
                            except Exception:
                                pass

            # Also broadcast to rider stream
            try:
                await manager.broadcast_to_channel(f"rider_{user_id}", {
                    "event": "RIDER_GPS_UPDATE",
                    "riderId": user_id,
                    "lat": float(lat),
                    "lng": float(lng),
                    "timestamp": datetime.utcnow().isoformat()
                })
            except Exception:
                pass

            return {"success": True}
        else:
            raise HTTPException(status_code=404, detail="User not found")
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update coordinates: {str(e)}")


@router.post("/batch/accept")
async def accept_batch_orders(
    payload: Dict[str, Any] = Body(...),
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Accept multiple clustered orders in a single trip for batch delivery.
    Assigns rider to all orders, marks them as SHIPPED with shippedAt timestamp.
    """
    require_delivery_or_admin(current_user)
    user_id = current_user.get("id") or current_user.get("sub")
    order_ids = payload.get("orderIds") or []

    if not order_ids or not isinstance(order_ids, list):
        raise HTTPException(status_code=400, detail="orderIds list is required")

    try:
        clean_ids = [str(oid).strip().lstrip("#") for oid in order_ids]
        stmt = select(Order).where(Order.id.in_(clean_ids))
        res = await db.execute(stmt)
        orders = res.scalars().all()

        if len(orders) != len(clean_ids):
            found_ids = {o.id for o in orders}
            missing = [cid for cid in clean_ids if cid not in found_ids]
            if missing:
                r_stmt = select(Order).where(Order.readableId.in_(missing))
                r_res = await db.execute(r_stmt)
                r_orders = r_res.scalars().all()
                orders = list(orders) + list(r_orders)

        if not orders:
            raise HTTPException(status_code=404, detail="No matching orders found to batch accept")

        user_role = str(current_user.get("role", "")).upper()
        is_admin = user_role in ["ADMIN", "SUPER_ADMIN", "SUPERADMIN"]
        user_store = current_user.get("assignedStoreId")

        # Verify none of them belong to another store or are already claimed by another rider
        for o in orders:
            if not is_admin and user_store and o.storeId and o.storeId != user_store:
                raise HTTPException(
                    status_code=403,
                    detail=f"Order #{o.readableId or o.id[:8]} belongs to a different store hub"
                )
            if o.deliveryUserId and o.deliveryUserId != user_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"Order #{o.readableId or o.id[:8]} is already assigned to another rider"
                )

        now = datetime.utcnow()
        for o in orders:
            o.deliveryUserId = user_id
            o.status = OrderStatus.SHIPPED
            o.shippedAt = now

        await db.commit()

        # Broadcast SHIPPED status to WebSockets for all accepted orders
        for o in orders:
            try:
                await manager.broadcast_to_channel(f"order_{o.id}", {
                    "event": "STATUS_UPDATE",
                    "orderId": o.id,
                    "status": "SHIPPED",
                    "timestamp": now.isoformat()
                })
            except Exception:
                pass

        # Zero-load Supabase Realtime broadcast so all other riders drop this order instantly
        try:
            from utils.supabase_broadcast import broadcast_supabase_realtime
            for o in orders:
                sb_payload = {
                    "id": o.id,
                    "orderId": o.id,
                    "readableId": o.readableId,
                    "status": "SHIPPED",
                    "deliveryUserId": user_id,
                    "updatedAt": now.isoformat()
                }
                cust_topics = [f"order-live-tracking-{o.id}"]
                if o.readableId:
                    clean_r = str(o.readableId).strip().lstrip("#")
                    cust_topics.append(f"order-live-tracking-{clean_r}")
                if o.userId:
                    cust_topics.append(f"customer-orders-{o.userId}")
                asyncio.create_task(broadcast_supabase_realtime(["admin-global-orders-websocket"], "order_claimed", sb_payload))
                asyncio.create_task(broadcast_supabase_realtime(cust_topics, "status_update", sb_payload))
        except Exception:
            pass

        return {
            "success": True,
            "message": f"Successfully accepted {len(orders)} orders for batch delivery!",
            "orderIds": [o.id for o in orders],
            "bonusEarning": 12.0 if len(orders) >= 2 else 0.0
        }
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to batch accept orders: {str(e)}")


# ─── AUTOMATED RIDER DISPATCH & DISTANCE MATRIX ───────────────────────────────────

async def dispatch_nearest_rider_for_order(order_id: str, db: Optional[AsyncSession] = None, max_distance_km: float = 12.0) -> Optional[dict]:
    """
    Automated Rider Dispatch entrypoint.
    If db session is omitted or closed (e.g. called from a background task),
    creates an isolated AsyncSessionLocal to safely perform the dispatch and commit.
    """
    if db is None:
        async with AsyncSessionLocal() as session:
            return await _dispatch_nearest_rider_internal(order_id, session, max_distance_km)
    return await _dispatch_nearest_rider_internal(order_id, db, max_distance_km)


async def _dispatch_nearest_rider_internal(order_id: str, db: AsyncSession, max_distance_km: float = 12.0) -> Optional[dict]:
    clean_id = str(order_id).strip().lstrip("#")
    stmt = select(Order).options(
        selectinload(Order.restaurant),
        selectinload(Order.address)
    ).where(or_(
        Order.id == clean_id,
        Order.readableId == clean_id,
        Order.readableId.like(f"{clean_id}-%"),
        Order.id.like(f"%{clean_id}%")
    )).order_by(Order.createdAt.asc())
    res = await db.execute(stmt)
    order = res.scalars().first()

    if not order:
        return None

    if order.deliveryUserId:
        r_stmt = select(User).where(User.id == order.deliveryUserId)
        r_res = await db.execute(r_stmt)
        assigned_user = r_res.scalars().first()
        return {
            "status": "ALREADY_ASSIGNED",
            "riderId": order.deliveryUserId,
            "riderName": assigned_user.name if assigned_user else "Assigned Rider"
        }

    # Determine pickup coordinates
    if order.restaurant and order.restaurant.lat is not None and order.restaurant.lng is not None:
        pickup_lat = float(order.restaurant.lat)
        pickup_lng = float(order.restaurant.lng)
        pickup_name = order.restaurant.name or "Restaurant"
    else:
        pickup_lat = 26.1534185
        pickup_lng = 80.1714024
        pickup_name = "FastKirana Darkstore Hub"
        if order.storeId:
            from models import DarkStore
            store_res = await db.execute(select(DarkStore).where(DarkStore.id == order.storeId))
            dark_store = store_res.scalars().first()
            if dark_store and dark_store.latitude is not None and dark_store.longitude is not None:
                pickup_lat = float(dark_store.latitude)
                pickup_lng = float(dark_store.longitude)
                pickup_name = dark_store.name or pickup_name

    # Query active, unblocked delivery partners with wallets
    from models import Role
    riders_stmt = select(User).options(selectinload(User.riderWallet)).where(
        User.role == Role.DELIVERY,
        User.isBlocked == False
    )
    if order.storeId:
        # Prioritize riders assigned to the same store or unassigned riders
        riders_stmt = riders_stmt.where(or_(User.assignedStoreId == order.storeId, User.assignedStoreId == None))

    riders_res = await db.execute(riders_stmt)
    candidate_riders = riders_res.scalars().all()

    if not candidate_riders:
        # Fallback to all unblocked delivery partners if store-specific query is empty
        fallback_stmt = select(User).options(selectinload(User.riderWallet)).where(
            User.role == Role.DELIVERY,
            User.isBlocked == False
        )
        fallback_res = await db.execute(fallback_stmt)
        candidate_riders = fallback_res.scalars().all()

    if not candidate_riders:
        return None

    order_dest_lat = float(order.address.lat) if (order.address and order.address.lat is not None) else None
    order_dest_lng = float(order.address.lng) if (order.address and order.address.lng is not None) else None
    is_cod_order = (order.paymentMethod == PaymentMethod.COD)
    order_total = float(order.total or 0.0)

    # Score each candidate rider
    scored_riders = []
    for r in candidate_riders:
        # 1. Cash In-Hand Safety Check for COD Orders
        wallet = r.riderWallet
        if wallet and is_cod_order:
            cash_in_hand = float(wallet.cashInHand or 0.0)
            cash_limit = float(wallet.cashLimit or 2000.0)
            if cash_in_hand + order_total > cash_limit:
                # Exceeds cash safety limit — require settlement first
                continue

        r_lat = r.liveLat if r.liveLat is not None else pickup_lat
        r_lng = r.liveLng if r.liveLng is not None else pickup_lng

        dist_km = haversine_km(pickup_lat, pickup_lng, float(r_lat), float(r_lng))
        if dist_km > max_distance_km:
            continue

        # Fetch rider's active in-flight orders
        active_orders_stmt = select(Order).options(selectinload(Order.address)).where(
            Order.deliveryUserId == r.id,
            Order.status.in_([OrderStatus.CONFIRMED, OrderStatus.PACKED, OrderStatus.SHIPPED])
        )
        active_orders_res = await db.execute(active_orders_stmt)
        active_orders = active_orders_res.scalars().all()
        active_count = len(active_orders)

        # Maximum 2-3 concurrent deliveries per rider to prevent customer SLA delays
        if active_count >= 3:
            continue

        # 2. Smart Route Batching Co-location Bonus
        route_bonus = 0.0
        if active_count > 0 and order_dest_lat is not None and order_dest_lng is not None:
            for act_ord in active_orders:
                if act_ord.address and act_ord.address.lat is not None and act_ord.address.lng is not None:
                    dest_dist = haversine_km(order_dest_lat, order_dest_lng, float(act_ord.address.lat), float(act_ord.address.lng))
                    # If second order destination is within 800m of an existing order on the same trip
                    if dest_dist <= 0.8:
                        route_bonus -= 3.0  # Big score discount to batch orders on the same route!
                    elif dest_dist <= 1.5:
                        route_bonus -= 1.5

        # Composite score: distance + workload penalty (1.5 km per order) + route batch bonus
        dispatch_score = dist_km + (active_count * 1.5) + route_bonus
        scored_riders.append({
            "rider": r,
            "distance_km": dist_km,
            "active_orders": active_count,
            "score": dispatch_score,
            "batched": route_bonus < 0
        })

    if not scored_riders:
        return None

    # Pick lowest score (nearest + least burdened + best route match)
    scored_riders.sort(key=lambda x: x["score"])
    best = scored_riders[0]
    best_rider = best["rider"]

    # Assign to order
    order.deliveryUserId = best_rider.id
    order.deliveryLat = float(best_rider.liveLat or pickup_lat)
    order.deliveryLng = float(best_rider.liveLng or pickup_lng)
    await db.commit()
    await db.refresh(order)

    # 1. Alert rider via dedicated WebSocket room
    try:
        await manager.broadcast_to_channel(f"rider_{best_rider.id}", {
            "event": "NEW_DELIVERY_TASK",
            "orderId": order.id,
            "readableId": order.readableId,
            "pickupName": pickup_name,
            "pickupLat": pickup_lat,
            "pickupLng": pickup_lng,
            "customerAddress": order.address.street if (order.address and order.address.street) else ((order.address.city if (order.address and order.address.city) else "Local Express Area")),
            "distanceKm": round(best["distance_km"], 2),
            "total": float(order.total),
            "paymentMethod": order.paymentMethod.value,
            "timestamp": datetime.utcnow().isoformat()
        })
    except Exception:
        pass

    # 2. Alert customer tracking room with rider details
    try:
        await manager.broadcast_to_channel(f"order_{order.id}", {
            "event": "RIDER_ASSIGNED",
            "orderId": order.id,
            "riderName": best_rider.name,
            "riderPhone": best_rider.phone,
            "riderLat": float(order.deliveryLat),
            "riderLng": float(order.deliveryLng),
            "timestamp": datetime.utcnow().isoformat()
        })
    except Exception:
        pass

    return {
        "status": "ASSIGNED",
        "riderId": best_rider.id,
        "riderName": best_rider.name,
        "riderPhone": best_rider.phone,
        "distanceKm": round(best["distance_km"], 2),
        "activeWorkload": best["active_orders"]
    }


@router.post("/auto-dispatch/{order_id}")
async def auto_dispatch_endpoint(
    order_id: str,
    current_user: dict = Depends(require_auth),
    db: AsyncSession = Depends(get_db)
):
    """
    Automated Rider Dispatch & Distance Matrix:
    Instantly finds the nearest online delivery partner using GPS Haversine distance,
    assigns them to the order, and broadcasts real-time alerts to both rider & customer.
    """
    result = await dispatch_nearest_rider_for_order(order_id, db)
    if not result:
        return {
            "success": False,
            "message": "No online delivery partners currently available in range (12 km)."
        }
    return {
        "success": True,
        "message": f"Assigned to {result.get('riderName')} ({result.get('distanceKm')} km away)",
        "dispatch": result
    }


