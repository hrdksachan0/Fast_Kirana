"""
Blinkit-style COD & Anti-Fake-Order Risk Shield.
Protects dark stores and restaurants against prank / scripted COD orders
while allowing admins (create-on-behalf) and genuine customers uninterrupted checkout.
"""

import logging
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from fastapi import HTTPException
from sqlalchemy import func, and_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from models import Order, OrderStatus, PaymentMethod
from routers.orders_service import get_distance_km

logger = logging.getLogger("cod_risk")

ACTIVE_COD_STATUSES = [
    OrderStatus.ADMIN_PENDING,
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.PACKED,
    OrderStatus.SHIPPED,
]


async def evaluate_cod_risk(
    *,
    db: AsyncSession,
    user_id: str,
    caller_role: str,
    payment_method: str,
    final_total: float,
    delivery_method: str,
    settings_map: Dict[str, str],
    target_lat: Optional[float] = None,
    target_lng: Optional[float] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Validate COD & order velocity risk rules before stock lock / order creation.
    Raises HTTPException(403/429) on abusive patterns; silent pass for prepaid UPI & admins.
    """
    if caller_role.upper() in ("ADMIN", "SUPER_ADMIN"):
        return

    # 1. Rapid order cooldown (blocks script/bot burst orders within 20s)
    cooldown_sec = int(float(settings_map.get("order_cooldown_seconds", 20) or 20))
    if cooldown_sec > 0 and payment_method == "COD":
        since_cool = datetime.utcnow() - timedelta(seconds=cooldown_sec)
        recent_res = await db.execute(
            select(func.count(Order.id)).where(
                Order.userId == user_id,
                Order.paymentMethod == PaymentMethod.COD,
                Order.createdAt >= since_cool,
                Order.status != OrderStatus.CANCELLED,
            )
        )
        if (recent_res.scalar() or 0) > 0:
            raise HTTPException(
                status_code=429,
                detail="Please wait a few seconds before placing another COD order.",
            )

    if payment_method != "COD":
        return

    # Check if COD risk shield is globally toggled off via settings
    if str(settings_map.get("cod_risk_shield_enabled", "true")).lower() == "false":
        return

    max_active_cod = int(float(settings_map.get("cod_max_active_orders", 2) or 2))
    new_user_cod_limit = float(settings_map.get("cod_new_user_limit", 1500.0) or 1500.0)
    max_recent_cancels = int(float(settings_map.get("cod_max_recent_cancels", 3) or 3))

    # 2. Active COD Order Cap (count distinct checkouts via COALESCE(combinedId, id) in last 48h)
    if max_active_cod > 0:
        since_48h = datetime.utcnow() - timedelta(hours=48)
        active_cod_res = await db.execute(
            select(func.count(func.distinct(func.coalesce(Order.combinedId, Order.id)))).where(
                Order.userId == user_id,
                Order.paymentMethod == PaymentMethod.COD,
                Order.status.in_(ACTIVE_COD_STATUSES),
                Order.createdAt >= since_48h,
            )
        )
        active_cod_count = int(active_cod_res.scalar() or 0)
        if active_cod_count >= max_active_cod:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"You already have {active_cod_count} active Cash on Delivery orders. "
                    "Please complete delivery or pay online via UPI."
                ),
            )

    # 3. Delivered vs Recent Cancelled COD Stats (Trust & RTO Score)
    delivered_res = await db.execute(
        select(func.count(func.distinct(func.coalesce(Order.combinedId, Order.id)))).where(
            Order.userId == user_id,
            Order.status == OrderStatus.DELIVERED,
        )
    )
    delivered_count = int(delivered_res.scalar() or 0)

    if max_recent_cancels > 0:
        since_14d = datetime.utcnow() - timedelta(days=14)
        cancelled_cod_res = await db.execute(
            select(func.count(func.distinct(func.coalesce(Order.combinedId, Order.id)))).where(
                Order.userId == user_id,
                Order.paymentMethod == PaymentMethod.COD,
                Order.status == OrderStatus.CANCELLED,
                Order.createdAt >= since_14d,
            )
        )
        cancelled_cod_count = int(cancelled_cod_res.scalar() or 0)
        if cancelled_cod_count >= max_recent_cancels and delivered_count < 2:
            logger.warning(
                f"[COD_SHIELD] Blocked COD for user={user_id}: recent_cancels={cancelled_cod_count}, delivered={delivered_count}"
            )
            raise HTTPException(
                status_code=403,
                detail=(
                    "Cash on Delivery is temporarily disabled on this account due to repeated cancelled orders. "
                    "Please use UPI / Online Payment."
                ),
            )

    # 4. New Account High-Value COD Cap (0 delivered orders -> max ₹1,500 COD)
    if delivered_count == 0 and new_user_cod_limit > 0 and final_total > new_user_cod_limit:
        logger.warning(
            f"[COD_SHIELD] Capped new-account COD for user={user_id}: total={final_total} > {new_user_cod_limit}"
        )
        raise HTTPException(
            status_code=403,
            detail=(
                f"Cash on Delivery on first orders is capped at ₹{int(new_user_cod_limit)}. "
                "Please pay online via UPI for higher value orders."
            ),
        )

    # 5. Live GPS vs Delivery Address mismatch check for brand-new accounts (if client passes GPS)
    if payload and delivered_count == 0 and delivery_method == "DELIVERY" and not payload.get("isOrderForSomeone"):
        raw_gps_lat = payload.get("customerLat") or payload.get("currentLat") or payload.get("gpsLat")
        raw_gps_lng = payload.get("customerLng") or payload.get("currentLng") or payload.get("gpsLng")
        if raw_gps_lat is not None and raw_gps_lng is not None and target_lat is not None and target_lng is not None:
            try:
                gps_dist_km = get_distance_km(float(raw_gps_lat), float(raw_gps_lng), float(target_lat), float(target_lng))
                if gps_dist_km > 10.0 and final_total >= 500.0:
                    logger.warning(
                        f"[COD_SHIELD] GPS mismatch ({gps_dist_km:.1f}km) for new-account COD user={user_id}"
                    )
                    raise HTTPException(
                        status_code=403,
                        detail=(
                            "Your current location is far from the delivery address. "
                            "For security, please pay online via UPI or use 'Order for Someone Else'."
                        ),
                    )
            except HTTPException:
                raise
            except Exception:
                pass
