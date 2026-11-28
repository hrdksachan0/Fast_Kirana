from fastapi import APIRouter, Depends, HTTPException, status, Query, Body, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import func, and_, or_, desc, text, update, delete, case
from datetime import datetime, date, time, timedelta, timezone
import uuid
import re
import json
import math
import asyncio
from typing import List, Dict, Any, Optional

from database import get_db
from models import (
    User, Order, RiderWallet, CashDepositTransaction, Role, 
    OrderStatus, PaymentMethod, PaymentStatus, StoreSetting, 
    Product, Category, OrderItem, Restaurant, DarkStore, Address
)
from schemas import CashDepositRequest, FinancialSummaryOut
from routers.auth import require_admin
from routers.websockets import manager
from routers.stores_service import clear_stores_cache
from routers.settings import clear_settings_cache, toggle_serviceability, ServiceabilityToggleRequest
from utils.audit import log_admin_action, is_super_admin
import logging

logger = logging.getLogger(__name__)

def _get_admin_attr(admin_obj: Any, attr: str, default: Any = None) -> Any:
    if isinstance(admin_obj, dict):
        return admin_obj.get(attr, default)
    return getattr(admin_obj, attr, default)

def resolve_effective_admin_store(current_admin: Any, requested_store: Optional[str]) -> Optional[str]:
    assigned = _get_admin_attr(current_admin, "assignedStoreId")
    if assigned:
        return str(assigned).strip()
    if requested_store and str(requested_store).lower() != "all":
        return str(requested_store).strip()
    return None

def to_iso_utc(dt: Any) -> Optional[str]:
    if not dt:
        return None
    iso = dt.isoformat()
    return iso if iso.endswith("Z") else f"{iso}Z"

router = APIRouter(prefix="/admin", tags=["Admin Reconciliation & Reports"])


@router.post("/serviceability/toggle")
async def admin_toggle_serviceability_alias(
    body: ServiceabilityToggleRequest,
    current_admin: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Direct alias for /api/admin/serviceability/toggle matching FastKirana Flutter OPS client.
    """
    return await toggle_serviceability(body, current_admin, db)


@router.get("/rider-cash")
@router.get("/rider-cash/")
async def get_admin_rider_cash_summary(
    storeId: Optional[str] = Query(None),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Real-time financial reconciliation & rider cash balances
    """
    # Indian Standard Time (UTC +5:30) for today's midnight
    ist = timezone(timedelta(hours=5, minutes=30))
    now_ist = datetime.now(ist)
    today_start_ist = datetime.combine(now_ist.date(), time.min, tzinfo=ist)
    today_start = today_start_ist.astimezone(timezone.utc).replace(tzinfo=None)

    # 1. Fetch riders using standard SQLAlchemy enum filter scoped by store
    rider_stmt = select(User).options(selectinload(User.riderWallet)).where(
        User.role == Role.DELIVERY
    )
    effective_store = resolve_effective_admin_store(current_admin, storeId)
    if effective_store and effective_store.lower() != 'all':
        rider_stmt = rider_stmt.where(User.assignedStoreId == effective_store)

    rider_res = await db.execute(rider_stmt)
    riders = rider_res.scalars().all()

    # Pre-fetch store names for mapping
    stores_res = await db.execute(select(DarkStore.id, DarkStore.name))
    store_map = {row[0]: row[1] for row in stores_res.all()}

    # Ensure wallet exists for every rider safely without expiring session instances
    rider_list = []
    pending_rider_cash = 0.0

    new_wallets_added = False
    for r in riders:
        wallet = r.riderWallet
        if not wallet:
            wallet = RiderWallet(
                id=f"rw_{r.id}",
                userId=r.id,
                cashInHand=0.0,
                cashLimit=2000.0,
                totalCollected=0.0,
                totalDeposited=0.0
            )
            db.add(wallet)
            r.riderWallet = wallet
            new_wallets_added = True

    if new_wallets_added:
        try:
            await db.flush()
        except Exception as e:
            logger.warning(f"Failed to flush auto-created rider wallets: {e}")

    for r in riders:
        wallet = r.riderWallet
        wallet_cash = float(wallet.cashInHand) if (wallet and wallet.cashInHand is not None) else 0.0
        pending_rider_cash += wallet_cash

        # Active orders currently assigned and in progress
        active_stmt = select(func.count(Order.id)).where(
            and_(
                Order.deliveryUserId == r.id,
                Order.status.notin_([OrderStatus.DELIVERED, OrderStatus.CANCELLED])
            )
        )
        active_res = await db.execute(active_stmt)
        active_count = active_res.scalar() or 0

        # Fetch today's COD stats for rider (deliveredAt filtering in IST)
        cod_stmt = select(func.count(Order.id), func.coalesce(func.sum(Order.total), 0.0)).where(
            and_(
                Order.deliveryUserId == r.id,
                Order.paymentMethod == PaymentMethod.COD,
                Order.status == OrderStatus.DELIVERED,
                func.coalesce(Order.deliveredAt, Order.createdAt) >= today_start
            )
        )
        cod_res = await db.execute(cod_stmt)
        today_cod_count, today_cod_total = cod_res.first() or (0, 0.0)

        # Fetch today's Online/UPI stats for rider (exact parity with /api/delivery/wallet)
        online_rider_stmt = select(func.count(Order.id), func.coalesce(func.sum(Order.total), 0.0)).where(
            and_(
                Order.deliveryUserId == r.id,
                Order.paymentMethod != PaymentMethod.COD,
                Order.status == OrderStatus.DELIVERED,
                func.coalesce(Order.deliveredAt, Order.createdAt) >= today_start
            )
        )
        online_rider_res = await db.execute(online_rider_stmt)
        today_online_count, today_online_total = online_rider_res.first() or (0, 0.0)

        # Fetch today's deposits
        dep_stmt = select(func.coalesce(func.sum(CashDepositTransaction.amount), 0.0)).where(
            and_(
                CashDepositTransaction.riderId == r.id,
                CashDepositTransaction.createdAt >= today_start
            )
        )
        dep_res = await db.execute(dep_stmt)
        today_dep_total = dep_res.scalar() or 0.0

        today_total_orders = (today_cod_count or 0) + (today_online_count or 0)
        today_total_money = float(today_cod_total or 0.0) + float(today_online_total or 0.0)

        rider_list.append({
            "id": r.id,
            "name": r.name or "Rider",
            "email": r.email,
            "phone": r.phone or "",
            "image": r.image,
            "cashInHand": wallet_cash,
            "cashLimit": float(wallet.cashLimit) if (wallet and wallet.cashLimit is not None) else 2000.0,
            "totalCollected": float(wallet.totalCollected) if (wallet and wallet.totalCollected is not None) else 0.0,
            "totalDeposited": float(wallet.totalDeposited) if (wallet and wallet.totalDeposited is not None) else 0.0,
            "activeOrdersCount": active_count,
            "todayTotalOrdersCount": today_total_orders,
            "todayTotalDeliveredMoney": today_total_money,
            "todayCodOrdersCount": today_cod_count or 0,
            "todayCodTotal": float(today_cod_total or 0.0),
            "todayOnlineOrdersCount": today_online_count or 0,
            "todayOnlineTotal": float(today_online_total or 0.0),
            "todayDepositedTotal": float(today_dep_total or 0.0),
            "assignedStoreId": r.assignedStoreId,
            "storeName": store_map.get(r.assignedStoreId) if r.assignedStoreId else None
        })

    # 2. Overall Financial Summary Today (Scoped by store if provided)
    order_filter = [
        Order.status == OrderStatus.DELIVERED,
        func.coalesce(Order.deliveredAt, Order.createdAt) >= today_start
    ]
    if effective_store and effective_store.lower() != 'all':
        order_filter.append(Order.storeId == effective_store)

    online_stmt = select(func.coalesce(func.sum(Order.total), 0.0)).where(
        and_(
            *order_filter,
            Order.paymentMethod != PaymentMethod.COD,
            Order.paymentStatus == PaymentStatus.PAID
        )
    )
    online_revenue = (await db.execute(online_stmt)).scalar() or 0.0

    delivered_cod_stmt = select(func.coalesce(func.sum(Order.total), 0.0)).where(
        and_(
            *order_filter,
            Order.paymentMethod == PaymentMethod.COD
        )
    )
    delivered_cod_today = (await db.execute(delivered_cod_stmt)).scalar() or 0.0

    counter_cash_stmt = select(func.coalesce(func.sum(Order.total), 0.0)).where(
        and_(
            *order_filter,
            Order.paymentMethod == PaymentMethod.COD,
            Order.deliveryUserId.is_(None)
        )
    )
    counter_cash_today = (await db.execute(counter_cash_stmt)).scalar() or 0.0

    dep_filter = [CashDepositTransaction.createdAt >= today_start]
    if effective_store and effective_store.lower() != 'all':
        total_dep_stmt = select(func.coalesce(func.sum(CashDepositTransaction.amount), 0.0)).join(
            User, CashDepositTransaction.riderId == User.id
        ).where(
            and_(*dep_filter, User.assignedStoreId == effective_store)
        )
    else:
        total_dep_stmt = select(func.coalesce(func.sum(CashDepositTransaction.amount), 0.0)).where(
            and_(*dep_filter)
        )
    total_dep_today = (await db.execute(total_dep_stmt)).scalar() or 0.0

    total_orders_today = sum(r["todayTotalOrdersCount"] for r in rider_list)
    total_money_today = sum(r["todayTotalDeliveredMoney"] for r in rider_list)

    # 3. Recent Deposit Logs
    if effective_store and effective_store.lower() != 'all':
        recent_dep_stmt = select(CashDepositTransaction).join(
            User, CashDepositTransaction.riderId == User.id
        ).where(
            User.assignedStoreId == effective_store
        ).order_by(desc(CashDepositTransaction.createdAt)).limit(20)
    else:
        recent_dep_stmt = select(CashDepositTransaction).order_by(desc(CashDepositTransaction.createdAt)).limit(20)

    recent_dep_res = await db.execute(recent_dep_stmt)
    recent_deps = recent_dep_res.scalars().all()

    return {
        "riders": rider_list,
        "summary": {
            "onlineRevenueToday": float(online_revenue),
            "deliveredCodToday": float(delivered_cod_today),
            "counterCashToday": float(counter_cash_today),
            "totalCashDepositedToday": float(total_dep_today),
            "pendingRiderCash": float(pending_rider_cash),
            "activeRidersCount": len(rider_list),
            "totalOrdersDeliveredToday": total_orders_today,
            "totalDeliveredMoneyToday": float(total_money_today)
        },
        "recentDeposits": [
            {
                "id": d.id,
                "riderId": d.riderId,
                "amount": float(d.amount),
                "notes": d.notes,
                "createdAt": d.createdAt
            } for d in recent_deps
        ]
    }


@router.post("/rider-cash")
@router.post("/rider-cash/")
async def settle_rider_cash(
    payload: CashDepositRequest,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    1-Click Cash Settlement: Reduces rider cash in hand and logs transaction
    """
    stmt = select(RiderWallet).where(RiderWallet.userId == payload.riderId)
    res = await db.execute(stmt)
    wallet = res.scalars().first()

    if not wallet:
        raise HTTPException(status_code=404, detail="Rider wallet not found")

    deposit_amount = payload.amount
    wallet.cashInHand = max(0.0, float(wallet.cashInHand) - deposit_amount)
    wallet.totalDeposited += deposit_amount

    transaction = CashDepositTransaction(
        id=f"tx_{uuid.uuid4().hex[:12]}",
        riderId=payload.riderId,
        adminId=_get_admin_attr(current_admin, "id"),
        amount=deposit_amount,
        status="APPROVED",
        notes=payload.notes
    )
    db.add(transaction)

    # H22 FIX: Mark delivered COD orders for this rider as settled to admin
    now = datetime.utcnow()
    settle_stmt = (
        update(Order)
        .where(
            Order.deliveryUserId == payload.riderId,
            Order.status == OrderStatus.DELIVERED,
            Order.paymentMethod == PaymentMethod.COD,
            Order.cashSettledToAdmin == False
        )
        .values(cashSettledToAdmin=True, cashSettledAt=now)
    )
    await db.execute(settle_stmt)

    await db.commit()
    await db.refresh(wallet)

    return {
        "success": True,
        "message": f"Successfully settled {deposit_amount:.2f} cash for rider!",
        "newCashInHand": float(wallet.cashInHand)
    }


@router.delete("/rider-cash")
@router.delete("/rider-cash/")
async def delete_rider_cash_log(
    id: Optional[str] = Query(None),
    clearAll: Optional[bool] = Query(False),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """Delete a specific cash deposit log or clear all deposit logs."""
    try:
        if id:
            stmt = delete(CashDepositTransaction).where(CashDepositTransaction.id == id)
            await db.execute(stmt)
            await db.commit()
            return {"success": True, "message": "Cash deposit log deleted."}

        if clearAll:
            stmt = delete(CashDepositTransaction)
            res = await db.execute(stmt)
            await db.commit()
            return {"success": True, "message": "Cleared cash deposit logs."}

        raise HTTPException(status_code=400, detail="Missing id or clearAll parameter")
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=str(e))



@router.api_route("/settings", methods=["PATCH", "POST"])
async def save_admin_settings(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Update administrative store configuration settings (run database writes only for changed keys).
    Supports storeId scoped overrides and synchronizes dark stores table and in-memory caches.
    Restricted to Super Admin only.
    """
    if not is_super_admin(current_admin):
        raise HTTPException(status_code=403, detail="Forbidden: Only Super Admin can modify store configuration settings")

    try:
        changed_keys = list(payload.keys())[:30]
        store_id = payload.pop("storeId", None)
        is_store_scoped = bool(store_id and store_id != "all")
        prefix = f"store:{store_id}:" if is_store_scoped else ""

        stmt = select(StoreSetting)
        res = await db.execute(stmt)
        current_settings = res.scalars().all()
        current_map = {s.key: s.value for s in current_settings}
        current_settings_by_key = {s.key: s for s in current_settings}

        for key, val in payload.items():
            str_val = str(val)
            scoped_key = f"{prefix}{key}" if is_store_scoped else key
            
            existing = current_settings_by_key.get(scoped_key)
            if existing:
                if existing.value != str_val:
                    existing.value = str_val
            else:
                new_s = StoreSetting(id=f"ss_{uuid.uuid4().hex[:16]}", key=scoped_key, value=str_val)
                db.add(new_s)
                current_settings_by_key[scoped_key] = new_s

            # If base Ghatampur hub, sync un-scoped legacy keys too
            if store_id == "hub-209206":
                base_existing = current_settings_by_key.get(key)
                if base_existing:
                    if base_existing.value != str_val:
                        base_existing.value = str_val
                else:
                    new_base = StoreSetting(id=f"ss_{uuid.uuid4().hex[:16]}", key=key, value=str_val)
                    db.add(new_base)
                    current_settings_by_key[key] = new_base

        # Sync DarkStore table fields for this specific hub or default central hub
        target_hub_id = store_id if is_store_scoped else "hub-209206"
        hub_res = await db.execute(select(DarkStore).where(DarkStore.id == target_hub_id))
        hub_obj = hub_res.scalars().first()
        if hub_obj:
            if "grocery_auto_timing" in payload or "grocery_mart_open" in payload or "grocery_open_time" in payload or "grocery_close_time" in payload:
                from routers.stores_service import check_is_store_open
                merged_timing_map = {**current_map, **{k: str(v) for k, v in payload.items()}}
                hub_obj.groceryOpen = check_is_store_open(merged_timing_map, "grocery")
                if hub_obj.groceryOpen:
                    hub_obj.closeReason = None
                    hub_obj.pauseUntil = None
                else:
                    hub_obj.closeReason = "AUTO_SCHEDULE_CLOSED" if payload.get("grocery_auto_timing") == "true" else "MANUAL_OFF"
            elif "grocery_mart_open" in payload:
                is_open = str(payload["grocery_mart_open"]).lower() == "true"
                hub_obj.groceryOpen = is_open
                if is_open:
                    hub_obj.closeReason = None
                    hub_obj.pauseUntil = None
                else:
                    hub_obj.closeReason = "MANUAL_OFF"

            if "delivery_radius" in payload:
                try:
                    hub_obj.deliveryRadiusKm = float(payload["delivery_radius"])
                except Exception:
                    pass
            if "store_lat" in payload and "store_lng" in payload:
                try:
                    hub_obj.latitude = float(payload["store_lat"])
                    hub_obj.longitude = float(payload["store_lng"])
                except Exception:
                    pass

        # M14 FIX: Sync active restaurants if restaurant timings updated
        r_open = payload.get("restaurant_open_time")
        r_close = payload.get("restaurant_close_time")
        if r_open or r_close:
            try:
                r_update = {}
                if r_open:
                    r_update["openTime"] = str(r_open)
                if r_close:
                    r_update["closeTime"] = str(r_close)
                if r_update:
                    await db.execute(update(Restaurant).where(Restaurant.isActive == True).values(**r_update))
            except Exception as r_err:
                pass

        await db.commit()
        clear_stores_cache()
        clear_settings_cache()

        await log_admin_action(
            db,
            current_admin,
            "UPDATE",
            "SETTINGS",
            target_id=target_hub_id,
            store_id=target_hub_id,
            details={"keys": changed_keys},
            request=request,
        )

        return {"success": True}
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to save settings: {str(e)}")


@router.get("/reports")
async def get_sales_reports(
    startDate: Optional[str] = Query(None),
    endDate: Optional[str] = Query(None),
    storeId: Optional[str] = Query(None),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Generate dynamic sales dashboards reporting overall revenue, product breakdowns, and restaurant commissions.
    """
    try:
        now_utc = datetime.utcnow()
        ist_offset = timedelta(hours=5, minutes=30)
        now_ist = now_utc + ist_offset

        if startDate:
            start_local = datetime.strptime(f"{startDate} 00:00:00", "%Y-%m-%d %H:%M:%S")
            start = start_local - ist_offset
        else:
            start_local = datetime.combine((now_ist - timedelta(days=30)).date(), time.min)
            start = start_local - ist_offset
            startDate = start_local.strftime("%Y-%m-%d")

        if endDate:
            end_local = datetime.strptime(f"{endDate} 23:59:59", "%Y-%m-%d %H:%M:%S")
            end = end_local - ist_offset
        else:
            end_local = datetime.combine(now_ist.date(), time.max)
            end = end_local - ist_offset
            endDate = end_local.strftime("%Y-%m-%d")

        # 1. Fetch delivered orders with storeId filtering
        effective_store = resolve_effective_admin_store(current_admin, storeId)
        orders_stmt = select(Order).where(
            Order.status.in_([OrderStatus.DELIVERED, "DELIVERED"]),
            Order.createdAt >= start,
            Order.createdAt <= end
        )
        if effective_store and effective_store.lower() != 'all':
            orders_stmt = orders_stmt.where(Order.storeId == effective_store)

        orders_stmt = orders_stmt.order_by(Order.createdAt.asc())
        orders_res = await db.execute(orders_stmt)
        orders = orders_res.scalars().all()

        # 2. Fetch order items with LEFT JOINs to avoid dropping items missing categories/products
        # Live catalog/hub cost & variants are selected separately so catalog cost updates reflect immediately in reports.
        store_clause = 'AND o."storeId" = :store_id' if effective_store and effective_store.lower() != 'all' else ''
        inv_store_id = effective_store if (effective_store and effective_store.lower() != 'all') else 'hub-209206'
        items_sql = f"""
            SELECT oi."orderId", oi."productId", oi.price, COALESCE(p.mrp, oi.price) as mrp, oi.quantity, oi.name, 
                   COALESCE(p."costPrice", 0) as "liveCostPrice",
                   COALESCE(si."costPrice", 0) as "hubCostPrice",
                   p."updatedAt" as "prodUpdatedAt",
                   si."updatedAt" as "hubUpdatedAt",
                   COALESCE(oi."costPrice", 0) as "snapshotCostPrice",
                   COALESCE(p.price, 0) as "liveBasePrice",
                   COALESCE(p.vendor, 'Direct / FastMinute') as "vendor",
                   COALESCE(c.name, CASE WHEN p."restaurantId" IS NOT NULL THEN r.name ELSE 'General Grocery' END) as "categoryName",
                   COALESCE(c.slug, CASE WHEN p."restaurantId" IS NOT NULL THEN r.slug ELSE 'general-grocery' END) as "categorySlug",
                   p.tags as "productTags",
                   p.variants as "liveVariants",
                   oi.variants as "snapshotVariants",
                   oi."selectedVariant",
                   o."shopName" as "shopName",
                   p."restaurantId" as "prodRestaurantId",
                   o."restaurantId" as "orderRestaurantId",
                   r.name as "restaurantName",
                   r."commissionRate" as "restaurantCommissionRate",
                   o."orderType"::text as "orderType",
                   COALESCE(oi."refundAmount", 0)::float as "refundAmount",
                   COALESCE(oi."isRefunded", false) as "isRefunded",
                   CASE
                     WHEN (p.id IS NOT NULL AND p."restaurantId" IS NULL)
                       OR (p.id IS NULL AND o."restaurantId" IS NULL AND COALESCE(o."orderType"::text, 'GROCERY') = 'GROCERY')
                     THEN true ELSE false
                   END as "isGroceryProduct",
                   p."readableId" as "readableId",
                   p.stock as "stock",
                   p.unit as "unit"
            FROM order_items oi
            JOIN orders o ON oi."orderId" = o.id
            LEFT JOIN products p ON oi."productId" = p.id
            LEFT JOIN store_inventories si ON si."productId" = p.id AND si."storeId" = :inv_store_id
            LEFT JOIN categories c ON p."categoryId" = c.id
            LEFT JOIN restaurants r ON p."restaurantId" = r.id
            WHERE o.status::text = 'DELIVERED'
              AND o."createdAt" >= :start
              AND o."createdAt" <= :end
              {store_clause}
        """
        params = {"start": start, "end": end, "inv_store_id": inv_store_id}
        if effective_store and effective_store.lower() != 'all':
            params["store_id"] = effective_store
        items_res = await db.execute(text(items_sql), params)
        order_items = [dict(r._mapping) for r in items_res.all()]

        items_by_order = {}
        for item in order_items:
            oid = item["orderId"]
            if oid not in items_by_order:
                items_by_order[oid] = []
            items_by_order[oid].append(item)

        # Load restaurants for commission checks
        rest_stmt = select(Restaurant)
        rest_res = await db.execute(rest_stmt)
        all_restaurants = rest_res.scalars().all()

        restaurant_by_id = {r.id: r for r in all_restaurants}
        restaurant_by_name = {r.name.lower().strip(): r for r in all_restaurants}
        restaurant_by_slug = {r.slug.lower().strip(): r for r in all_restaurants}

        # Load settings
        settings_stmt = select(StoreSetting).where(StoreSetting.key.in_(["restaurant_commission"]))
        settings_res = await db.execute(settings_stmt)
        settings_map = {s.key: s.value for s in settings_res.scalars().all()}
        dynamic_commission_rate = float(settings_map.get("restaurant_commission", "10.0")) / 100.0

        def resolve_restaurant_for_item(item):
            # If it's a catalog grocery product with no restaurantId on the product, it is NEVER a restaurant item
            if item.get("isGroceryProduct"):
                return None

            r_id = item.get("prodRestaurantId")
            if r_id and r_id in restaurant_by_id:
                return restaurant_by_id[r_id]

            # Only for custom items where productId is NULL (e.g. restaurant manual chef item)
            if not item.get("productId"):
                o_rid = item.get("orderRestaurantId")
                if o_rid and o_rid in restaurant_by_id:
                    return restaurant_by_id[o_rid]

            # Exact category name or slug match only
            cat_name = (item.get("categoryName") or "").strip().lower()
            cat_slug = (item.get("categorySlug") or "").strip().lower()
            for r in all_restaurants:
                if r.name.lower() == cat_name or r.slug.lower() == cat_slug:
                    return r

            return None

        missing_cost_products_map = {}

        def _parse_variants_list(raw_variants):
            if not raw_variants:
                return []
            try:
                parsed = json.loads(raw_variants) if isinstance(raw_variants, str) else raw_variants
                if isinstance(parsed, list):
                    return parsed
                if isinstance(parsed, dict):
                    if isinstance(parsed.get("productVariants"), list):
                        return parsed["productVariants"]
                    if isinstance(parsed.get("variants"), list):
                        return parsed["variants"]
            except Exception:
                pass
            return []

        def _canonicalize_unit(s):
            t = re.sub(r'[,;()\[\]]', ' ', str(s or '').lower())
            t = re.sub(r'\s+', ' ', t).strip()
            t = re.sub(r'\b(kilograms?|kgs)\b', 'kg', t)
            t = re.sub(r'\b(grams?|gms|gm)\b', 'g', t)
            t = re.sub(r'\b(millilitres?|milliliters?|mls)\b', 'ml', t)
            t = re.sub(r'\b(litres?|liters?|ltrs|ltr)\b', 'l', t)
            t = re.sub(r'\b(pieces?|pcs)\b', 'pc', t)
            t = re.sub(r'\b(packets?|pkts)\b', 'pkt', t)
            return re.sub(r'[^a-z0-9]', '', t)

        def _extract_variant_from_name(name):
            if not name:
                return ""
            matches = [c.strip() for c in re.findall(r'[\(\[]([^\)\]]+)[\)\]]', str(name)) if c and c.strip()]
            if not matches:
                return ""
            for c in matches:
                if re.search(r'\b(\d+|half|full|serving|pc|pcs|kg|g|gm|gms|ml|l|ltr|pack)\b', c, re.IGNORECASE):
                    return c
            return matches[-1]

        def _extract_variant_cost(variants_list, target_variant, item_price):
            if not variants_list:
                return 0.0
            norm_target = re.sub(r'[^a-z0-9]', '', (target_variant or '').lower())
            canon_target = _canonicalize_unit(target_variant)
            if norm_target or canon_target:
                for v in variants_list:
                    if not isinstance(v, dict):
                        continue
                    v_name_raw = str(v.get("name") or '')
                    v_unit_raw = str(v.get("unit") or '')
                    v_name = re.sub(r'[^a-z0-9]', '', v_name_raw.lower())
                    v_unit = re.sub(r'[^a-z0-9]', '', v_unit_raw.lower())
                    if (
                        (norm_target and (v_name == norm_target or v_unit == norm_target))
                        or (canon_target and (_canonicalize_unit(v_name_raw) == canon_target or _canonicalize_unit(v_unit_raw) == canon_target))
                    ):
                        try:
                            cp = float(v.get("costPrice") or v.get("cp") or v.get("cost") or 0.0)
                            if cp > 0:
                                return cp
                        except (TypeError, ValueError):
                            pass
            if float(item_price or 0.0) > 0:
                for v in variants_list:
                    if not isinstance(v, dict):
                        continue
                    try:
                        if float(v.get("price") or 0.0) > 0 and abs(float(v.get("price") or 0.0) - float(item_price or 0.0)) < 0.01:
                            cp = float(v.get("costPrice") or v.get("cp") or v.get("cost") or 0.0)
                            if cp > 0:
                                return cp
                    except (TypeError, ValueError):
                        pass
            return 0.0

        def get_item_metrics(item):
            gross_rev = float(item["price"] or 0.0) * float(item["quantity"] or 1)
            item_refund = float(item.get("refundAmount") or 0.0)
            item_rev = max(0.0, gross_rev - item_refund)
            
            if item.get("isRefunded") and item_rev == 0:
                return 0.0, 0.0, 0.0, None, 0.0, True

            # Catalog grocery products (p.restaurantId IS NULL) are NEVER restaurant items
            if item.get("isGroceryProduct"):
                matched_rest = None
                is_r = False
            else:
                matched_rest = resolve_restaurant_for_item(item)
                is_r = bool(matched_rest) or bool(item.get("prodRestaurantId"))

            if is_r:
                comm_rate = dynamic_commission_rate
                if matched_rest and matched_rest.commissionRate is not None:
                    raw_rate = float(matched_rest.commissionRate)
                    comm_rate = raw_rate / 100.0 if raw_rate > 1.0 else raw_rate
                elif item.get("restaurantCommissionRate") is not None:
                    raw_rate = float(item["restaurantCommissionRate"])
                    comm_rate = raw_rate / 100.0 if raw_rate > 1.0 else raw_rate

                item_profit = item_rev * comm_rate
                item_cost = item_rev * (1.0 - comm_rate)
                qty_val = float(item.get("quantity") or 1)
                unit_cost = (item_cost / qty_val) if qty_val > 0 else item_cost
                return item_cost, item_rev, item_profit, matched_rest, unit_cost, True

            target_variant = (item.get("selectedVariant") or "").strip() or _extract_variant_from_name(item.get("name"))

            live_variants = _parse_variants_list(item.get("liveVariants"))
            snapshot_variants = _parse_variants_list(item.get("snapshotVariants"))
            hub_cost = float(item.get("hubCostPrice") or 0.0)
            live_cost = float(item.get("liveCostPrice") or 0.0)
            snapshot_cost = float(item.get("snapshotCostPrice") or 0.0)
            live_base_price = float(item.get("liveBasePrice") or 0.0)
            item_price = float(item.get("price") or 0.0)
            prod_unit_canon = _canonicalize_unit(item.get("unit"))
            target_var_canon = _canonicalize_unit(target_variant)

            # 1. Always prefer live updated catalog variant cost first
            cost_price = _extract_variant_cost(live_variants, target_variant, item_price)

            # 2. Live hub / product base cost (when single/no multi-price variant mismatch)
            is_base_match = (
                len(live_variants) <= 1
                or not target_var_canon
                or (prod_unit_canon and target_var_canon == prod_unit_canon)
                or (live_base_price > 0 and abs(live_base_price - item_price) < 0.01)
            )
            if cost_price <= 0 and is_base_match:
                prod_updated = item.get("prodUpdatedAt")
                hub_updated = item.get("hubUpdatedAt")
                prefer_hub = bool(hub_cost > 0 and hub_updated and (not prod_updated or hub_updated >= prod_updated))
                if prefer_hub:
                    cost_price = hub_cost
                elif live_cost > 0:
                    cost_price = live_cost
                elif hub_cost > 0:
                    cost_price = hub_cost

            # 3. Fallback to order-item snapshot only when live catalog has no cost set
            if cost_price <= 0:
                cost_price = _extract_variant_cost(snapshot_variants, target_variant, item_price)
            if cost_price <= 0 and snapshot_cost > 0:
                cost_price = snapshot_cost

            has_cost = cost_price > 0
            if not has_cost:
                prod_key = item.get("productId") or f"manual_{re.sub(r'[^a-z0-9]', '_', (item.get('name') or 'item').lower())}"
                missing_cost_products_map[prod_key] = {
                    "id": prod_key,
                    "name": item.get("name") or "Unnamed Product",
                    "price": item_price
                }
                return 0.0, item_rev, 0.0, None, 0.0, False

            item_cost = cost_price * float(item.get("quantity") or 1)
            item_profit = item_rev - item_cost

            return item_cost, item_rev, item_profit, None, cost_price, True

        # Aggregation metrics
        total_rev = 0.0
        total_profit = 0.0
        total_cost = 0.0
        total_misc_fee = 0.0
        total_taxes = 0.0
        total_delivery_fee = 0.0
        total_product_sales = 0.0

        # Treat combined sub-orders sharing combinedId as 1 single customer order
        unique_delivered_order_ids = set(
            (o.combinedId or o.id) for o in orders if o.deliveryMethod != "RETAIL"
        )
        total_orders = len(unique_delivered_order_ids)

        daily_data = {}
        curr_d = start_local.date()
        end_d = end_local.date()
        while curr_d <= end_d:
            d_str = curr_d.strftime("%Y-%m-%d")
            daily_data[d_str] = {"date": d_str, "sales": 0.0, "profit": 0.0, "orders": 0}
            curr_d += timedelta(days=1)

        category_data = {}
        product_data = {}
        daily_product_data = {}

        delivery_orders_count = 0
        delivery_sales = 0.0
        delivery_profit = 0.0
        pickup_orders_count = 0
        pickup_sales = 0.0
        pickup_profit = 0.0
        retail_orders_count = 0
        retail_sales = 0.0
        retail_profit = 0.0

        seen_daily_combined = set()
        seen_delivery_combined = set()
        seen_pickup_combined = set()
        seen_retail_combined = set()

        for order in orders:
            is_pickup = order.deliveryMethod == "PICKUP"
            is_retail = order.deliveryMethod == "RETAIL"
            order_master_key = order.combinedId or order.id
            created_at_ist = (order.createdAt + ist_offset) if order.createdAt else now_ist
            date_str = created_at_ist.strftime("%Y-%m-%d")

            raw_sales = float(order.total or order.subtotal or 0.0) if is_retail else (float(order.subtotal or 0.0) - float(order.discount or 0.0))
            order_sales = max(0.0, raw_sales - float(getattr(order, 'refundAmount', 0.0) or 0.0))

            if date_str not in daily_data:
                daily_data[date_str] = {"date": date_str, "sales": 0.0, "profit": 0.0, "orders": 0}

            if not is_retail:
                daily_key = f"{date_str}_{order_master_key}"
                if daily_key not in seen_daily_combined:
                    seen_daily_combined.add(daily_key)
                    daily_data[date_str]["orders"] += 1

                daily_data[date_str]["sales"] += order_sales
                total_rev += order_sales
                total_misc_fee += float(order.miscFee or 0.0)
                total_taxes += float(order.taxes or 0.0)
                total_delivery_fee += float(order.deliveryFee or 0.0)
                total_product_sales += order_sales

            order_items_list = items_by_order.get(order.id, [])
            order_cost = 0.0
            order_uncosted_rev = 0.0

            for item in order_items_list:
                cost, rev, profit, matched_rest, unit_cost, has_cost = get_item_metrics(item)
                order_cost += cost
                if not has_cost:
                    order_uncosted_rev += rev

                if is_retail:
                    continue

                is_grocery_prod = bool(item.get("isGroceryProduct"))
                
                if is_grocery_prod:
                    target_category_name = item.get("categoryName") or "Grocery Essentials"
                    target_type = "grocery"
                elif matched_rest:
                    target_category_name = matched_rest.name
                    target_type = "restaurant"
                elif item.get("prodRestaurantId"):
                    r_obj = restaurant_by_id.get(item["prodRestaurantId"])
                    target_category_name = r_obj.name if r_obj else (item.get("restaurantName") or "Restaurant Food")
                    target_type = "restaurant"
                else:
                    target_category_name = item.get("categoryName") or "General Store"
                    target_type = "grocery"

                # Category aggregation
                if target_category_name not in category_data:
                    category_data[target_category_name] = {
                        "categoryName": target_category_name,
                        "sales": 0.0,
                        "cost": 0.0,
                        "profit": 0.0,
                        "quantity": 0,
                        "type": target_type
                    }
                category_data[target_category_name]["sales"] += rev
                category_data[target_category_name]["cost"] += cost
                category_data[target_category_name]["profit"] += profit
                category_data[target_category_name]["quantity"] += int(item.get("quantity") or 1)

                # Smart Variant & Unit-Aware Product aggregation
                raw_variant = (item.get("selectedVariant") or "").strip()
                item_name = (item.get("name") or "Unnamed Product").strip()
                prod_unit = (item.get("unit") or "").strip()

                # Check if product name has a parenthetical unit/size (e.g., "500 g", "1 kg", "250 ml", "1 pc")
                # Distinguish from Hindi/English descriptors like (Atta), (Sabun), (Toast), (Oil), (Cumin Seeds)
                bracket_val = ""
                for candidate in re.findall(r'[\(\[]([^\)\]]+)[\)\]]', item_name):
                    cand_clean = candidate.strip()
                    if re.search(r'\b(\d+|half|full|serving|pc|pcs|kg|g|gm|gms|ml|l|ltr|pack)\b', cand_clean, re.IGNORECASE):
                        bracket_val = cand_clean
                        break

                # Priority:
                # 1. Explicit selectedVariant if it contains a measurable unit/pack size (supports "250gram", "500ml", "1 kg")
                # 2. bracket_val if it contains a measurable unit/pack size
                # 3. prod_unit from product master database (e.g., "100 g", "500 g", "250 g", "1 kg")
                # 4. Fallback to raw_variant or bracket_val
                unit_pattern = r'(\d+\s*(?:kg|g|gm|gms|gram|grams|ml|l|ltr|pc|pcs|pack)?|\b(?:half|full|serving|pc|pcs|kg|g|gm|gms|gram|grams|ml|l|ltr|pack)\b)'
                if raw_variant and re.search(unit_pattern, raw_variant, re.IGNORECASE):
                    resolved_variant = raw_variant
                elif bracket_val:
                    resolved_variant = bracket_val
                elif prod_unit:
                    resolved_variant = prod_unit
                elif raw_variant:
                    resolved_variant = raw_variant
                else:
                    resolved_variant = ""

                # Build clean display name with variant
                if resolved_variant:
                    if resolved_variant.lower() in item_name.lower():
                        display_name = item_name
                    else:
                        display_name = f"{item_name} ({resolved_variant})"
                else:
                    display_name = item_name

                norm_var = re.sub(r'[^a-z0-9]', '', resolved_variant.lower()) if resolved_variant else ''
                raw_pid = item.get("productId")
                if raw_pid:
                    p_id = f"{raw_pid}_{norm_var}" if norm_var else raw_pid
                else:
                    p_id = f"manual_{re.sub(r'[^a-z0-9]', '_', display_name.lower())}"

                qty_int = int(item.get("quantity") or 1)
                selling_rate = float(item.get("price") or 0.0)

                if p_id not in product_data:
                    product_data[p_id] = {
                        "productId": p_id,
                        "baseProductId": raw_pid,
                        "readableId": item.get("readableId"),
                        "stock": item.get("stock"),
                        "name": display_name,
                        "variantName": resolved_variant or None,
                        "mrp": float(item.get("mrp") or item.get("price") or 0.0),
                        "price": selling_rate,
                        "costPrice": unit_cost if has_cost else 0.0,
                        "costMissing": not has_cost and target_type != "restaurant",
                        "costedQty": 0,
                        "quantity": 0,
                        "sales": 0.0,
                        "totalCost": 0.0,
                        "profit": 0.0,
                        "categoryName": target_category_name,
                        "vendor": item.get("vendor") or "Direct / FastMinute",
                        "type": target_type
                    }
                product_data[p_id]["quantity"] += qty_int
                product_data[p_id]["sales"] += rev
                product_data[p_id]["totalCost"] += cost
                product_data[p_id]["profit"] += profit
                if has_cost:
                    product_data[p_id]["costedQty"] += qty_int

                # Date-wise product tracking for ledger & Excel
                daily_prod_key = f"{date_str}__{p_id}"
                if daily_prod_key not in daily_product_data:
                    daily_product_data[daily_prod_key] = {
                        "date": date_str,
                        "productId": p_id,
                        "baseProductId": raw_pid,
                        "name": display_name,
                        "variantName": resolved_variant or None,
                        "categoryName": target_category_name,
                        "vendor": item.get("vendor") or "Direct / FastMinute",
                        "type": target_type,
                        "quantity": qty_int,
                        "price": selling_rate,
                        "costPrice": unit_cost if has_cost else 0.0,
                        "costMissing": not has_cost and target_type != "restaurant",
                        "costedQty": qty_int if has_cost else 0,
                        "totalCost": cost,
                        "totalSales": rev,
                        "profit": profit
                    }
                else:
                    daily_product_data[daily_prod_key]["quantity"] += qty_int
                    daily_product_data[daily_prod_key]["totalSales"] += rev
                    daily_product_data[daily_prod_key]["totalCost"] += cost
                    daily_product_data[daily_prod_key]["profit"] += profit
                    if has_cost:
                        daily_product_data[daily_prod_key]["costedQty"] += qty_int

            order_profit = float(order.total or 0.0) - order_cost - order_uncosted_rev

            if not is_retail:
                daily_data[date_str]["profit"] += order_profit
                total_profit += order_profit
                total_cost += order_cost

            if is_pickup:
                if order_master_key not in seen_pickup_combined:
                    seen_pickup_combined.add(order_master_key)
                    pickup_orders_count += 1
                pickup_sales += order_sales
                pickup_profit += order_profit
            elif is_retail:
                if order_master_key not in seen_retail_combined:
                    seen_retail_combined.add(order_master_key)
                    retail_orders_count += 1
                retail_sales += order_sales
                retail_profit += order_profit
            else:
                if order_master_key not in seen_delivery_combined:
                    seen_delivery_combined.add(order_master_key)
                    delivery_orders_count += 1
                delivery_sales += order_sales
                delivery_profit += order_profit

        # Compute accurate weighted unit cost and selling price without faking 25% on uncosted items
        for p in product_data.values():
            costed_qty = p.pop("costedQty", 0)
            p["costMissing"] = (costed_qty == 0 and p.get("type") != "restaurant")
            p["costPrice"] = round(p["totalCost"] / costed_qty, 2) if costed_qty > 0 else 0.0
            if p["quantity"] > 0:
                p["price"] = round(p["sales"] / p["quantity"], 2)
            p["totalCost"] = round(p["totalCost"], 2)
            p["sales"] = round(p["sales"], 2)
            p["profit"] = round(p["profit"], 2)

        for dp in daily_product_data.values():
            costed_qty = dp.pop("costedQty", 0)
            dp["costMissing"] = (costed_qty == 0 and dp.get("type") != "restaurant")
            dp["costPrice"] = round(dp["totalCost"] / costed_qty, 2) if costed_qty > 0 else 0.0
            if dp["quantity"] > 0:
                dp["price"] = round(dp["totalSales"] / dp["quantity"], 2)
            dp["totalCost"] = round(dp["totalCost"], 2)
            dp["totalSales"] = round(dp["totalSales"], 2)
            dp["profit"] = round(dp["profit"], 2)

        daily_list = sorted(list(daily_data.values()), key=lambda x: x["date"])
        category_list = sorted(list(category_data.values()), key=lambda x: x["sales"], reverse=True)
        # Return 100% complete product list without arbitrary cutoff (prevents lower revenue items from disappearing)
        product_list = sorted(list(product_data.values()), key=lambda x: x["sales"], reverse=True)
        daily_product_list = sorted(list(daily_product_data.values()), key=lambda x: (x["date"], x["totalSales"]), reverse=True)

        average_order_value = total_rev / total_orders if total_orders > 0 else 0.0
        profit_margin = (total_profit / total_rev) * 100.0 if total_rev > 0 else 0.0

        return {
            "success": True,
            "summary": {
                "totalSales": round(total_rev, 2),
                "totalCollected": round(total_rev + total_delivery_fee + total_taxes + total_misc_fee, 2),
                "totalProfit": round(total_profit, 2),
                "totalCost": round(total_cost, 2),
                "totalOrders": total_orders,
                "averageOrderValue": round(average_order_value, 2),
                "profitMargin": round(profit_margin, 1),
                "totalMiscFee": round(total_misc_fee, 2),
                "totalTaxes": round(total_taxes, 2),
                "totalDeliveryFee": round(total_delivery_fee, 2),
                "productSales": round(total_product_sales, 2),
                "missingCostCount": len(missing_cost_products_map),
                "delivery": {
                    "ordersCount": delivery_orders_count,
                    "sales": round(delivery_sales, 2),
                    "profit": round(delivery_profit, 2)
                },
                "pickup": {
                    "ordersCount": pickup_orders_count,
                    "sales": round(pickup_sales, 2),
                    "profit": round(pickup_profit, 2)
                },
                "retail": {
                    "ordersCount": retail_orders_count,
                    "sales": round(retail_sales, 2),
                    "profit": round(retail_profit, 2)
                }
            },
            "dailySales": daily_list,
            "dailyProductSales": daily_product_list,
            "categorySales": category_list,
            "topProducts": product_list,
            "missingCostProducts": list(missing_cost_products_map.values())
        }

    except Exception as e:
        logger.error(f"Reports API error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate reports: {str(e)}")


@router.get("/orders")
async def get_admin_all_orders(
    status_filter: Optional[str] = None,
    storeId: Optional[str] = None,
    limit: int = 100,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get all orders across system for Admin view.
    """
    stmt = select(Order).options(
        selectinload(Order.items),
        selectinload(Order.user),
        selectinload(Order.address),
        selectinload(Order.deliveryUser)
    )
    if status_filter and status_filter != 'ALL':
        from sqlalchemy import cast, String as SAString
        stmt = stmt.where(cast(Order.status, SAString) == status_filter)
    if storeId:
        stmt = stmt.where(Order.storeId == storeId)
    stmt = stmt.order_by(desc(Order.createdAt)).limit(limit)

    res = await db.execute(stmt)
    orders = res.scalars().all()

    kot_map = {}
    if orders:
        oids = [o.id for o in orders if o.id]
        rids = [o.readableId for o in orders if o.readableId]
        try:
            k_res = await db.execute(
                text(
                    "SELECT order_id, readable_id, payload->>'printedBy' AS printed_by "
                    "FROM kitchen_kot_queue "
                    "WHERE order_id = ANY(:oids) OR readable_id = ANY(:rids)"
                ),
                {"oids": oids, "rids": rids or [""]},
            )
            for kr in k_res.mappings().all():
                pby = (kr["printed_by"] or "Admin").strip()
                if kr["order_id"]:
                    kot_map[kr["order_id"]] = pby
                if kr["readable_id"]:
                    kot_map[kr["readable_id"]] = pby
        except Exception:
            pass

    # Return formatted list matching Next.js Order response
    return [
        {
            "id": o.id,
            "readableId": o.readableId,
            "kotPrinted": bool(kot_map.get(o.id) or (kot_map.get(o.readableId) if o.readableId else None)),
            "kotPrintedBy": kot_map.get(o.id) or (kot_map.get(o.readableId) if o.readableId else None),
            "userId": o.userId,
            "addressId": o.addressId,
            "restaurantId": o.restaurantId,
            "combinedId": o.combinedId,
            "orderType": o.orderType.value if hasattr(o.orderType, 'value') else str(o.orderType),
            "deliveryMethod": o.deliveryMethod or "DELIVERY",
            "storeId": o.storeId,
            "notes": o.notes,
            "isB2B": bool(o.isB2B),
            "status": o.status.value if hasattr(o.status, 'value') else str(o.status),
            "subtotal": float(o.subtotal or 0.0),
            "discount": float(o.discount or 0.0),
            "deliveryFee": float(o.deliveryFee or 0.0),
            "taxes": float(o.taxes or 0.0),
            "miscFee": float(o.miscFee or 0.0),
            "total": float(o.total or 0.0),
            "paymentMethod": o.paymentMethod.value if hasattr(o.paymentMethod, 'value') else str(o.paymentMethod),
            "paymentStatus": o.paymentStatus.value if hasattr(o.paymentStatus, 'value') else str(o.paymentStatus),
            "estimatedDelivery": to_iso_utc(o.estimatedDelivery),
            "createdAt": to_iso_utc(o.createdAt),
            "updatedAt": to_iso_utc(o.updatedAt),
            "confirmedAt": to_iso_utc(o.confirmedAt),
            "packedAt": to_iso_utc(o.packedAt),
            "shippedAt": to_iso_utc(o.shippedAt),
            "deliveredAt": to_iso_utc(o.deliveredAt),
            "deliveryUserId": o.deliveryUserId,
            "assignedPickerId": o.assignedPickerId,
            "assignedChefId": o.assignedChefId,
            "deliveryLat": float(o.deliveryLat) if o.deliveryLat is not None else None,
            "deliveryLng": float(o.deliveryLng) if o.deliveryLng is not None else None,
            "shopName": o.shopName,
            "shopPhone": o.shopPhone,
            "couponCode": o.couponCode,
            "userName": (o.user.name.strip() if (o.user and o.user.name) else None) or "Customer",
            "userEmail": (o.user.email if o.user else None) or "",
            "userPhone": (o.address.phone if (o.address and o.address.phone) else None) or (o.user.phone if (o.user and o.user.phone) else None) or o.shopPhone or None,
            "deliveryBoyName": o.deliveryUser.name if o.deliveryUser else None,
            "deliveryBoyPhone": o.deliveryUser.phone if o.deliveryUser else None,
            "user": {
                "id": o.user.id if o.user else None,
                "name": (o.user.name.strip() if (o.user and o.user.name) else None) or "Customer",
                "phone": o.user.phone,
                "email": o.user.email
            } if o.user else None,
            "address": {
                "id": o.address.id if o.address else None,
                "houseNo": o.address.houseNo if o.address else "",
                "street": o.address.street if o.address else "",
                "area": o.address.area if o.address else "",
                "city": o.address.city if o.address else "",
                "pincode": o.address.pincode if o.address else "",
                "phone": o.address.phone if o.address else "",
            } if o.address else None,
            "deliveryUser": {
                "id": o.deliveryUser.id if o.deliveryUser else None,
                "name": o.deliveryUser.name if o.deliveryUser else "Rider",
                "phone": o.deliveryUser.phone if o.deliveryUser else "",
                "liveLat": float(o.deliveryUser.liveLat) if (o.deliveryUser and o.deliveryUser.liveLat is not None) else None,
                "liveLng": float(o.deliveryUser.liveLng) if (o.deliveryUser and o.deliveryUser.liveLng is not None) else None,
                "gpsUpdatedAt": to_iso_utc(o.deliveryUser.updatedAt) if (o.deliveryUser and o.deliveryUser.liveLat is not None and o.deliveryUser.liveLng is not None) else None,
            } if o.deliveryUser else None,
            "items": [
                {
                    "id": i.id,
                    "orderId": i.orderId,
                    "productId": i.productId,
                    "name": i.name,
                    "quantity": i.quantity,
                    "price": float(i.price or 0.0),
                    "imageUrl": i.imageUrl,
                    "selectedVariant": i.selectedVariant,
                    "notes": i.notes,
                    "variants": i.variants,
                } for i in (o.items or [])
            ]
        } for o in orders
    ]


@router.get("/dashboard")
async def get_admin_dashboard(
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get Admin dashboard overview statistics.
    """
    # Total orders
    total_orders_stmt = select(func.count(Order.id))
    total_orders = (await db.execute(total_orders_stmt)).scalar() or 0

    # Total revenue
    total_rev_stmt = select(func.coalesce(func.sum(Order.total), 0.0)).where(text("orders.\"paymentStatus\"::text = 'PAID'"))
    total_revenue = (await db.execute(total_rev_stmt)).scalar() or 0.0

    # Pending orders count
    pending_stmt = select(func.count(Order.id)).where(text("orders.status::text IN ('PENDING', 'CONFIRMED', 'PREPARING')"))
    pending_orders = (await db.execute(pending_stmt)).scalar() or 0

    # Total users count
    total_users_stmt = select(func.count(User.id))
    total_users = (await db.execute(total_users_stmt)).scalar() or 0

    return {
        "totalOrders": total_orders,
        "totalRevenue": float(total_revenue),
        "pendingOrders": pending_orders,
        "totalUsers": total_users,
        "timestamp": datetime.utcnow().isoformat()
    }


@router.get("/forecast")
@router.get("/inventory/forecast")
async def get_admin_inventory_forecast(
    storeId: Optional[str] = Query(None),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Generate inventory reorder suggestions and risk alerts based on 30-day velocity metrics with storeId scoping.
    """
    try:
        from models import StoreInventory
        
        effective_store_id = resolve_effective_admin_store(current_admin, storeId)

        # Load active products from categories other than cafe
        products_stmt = select(Product).options(selectinload(Product.category)).join(Category).where(
            Product.isAvailable == True,
            Product.restaurantId.is_(None),
            Category.slug != "cafe"
        )
        if effective_store_id and effective_store_id.lower() != 'all':
            products_stmt = products_stmt.where(
                Product.id.in_(
                    select(StoreInventory.productId).where(StoreInventory.storeId == effective_store_id)
                )
            )
        products_res = await db.execute(products_stmt)
        products = products_res.scalars().all()

        local_stock_map = {}
        if effective_store_id and effective_store_id.lower() != 'all':
            inv_res = await db.execute(select(StoreInventory).where(StoreInventory.storeId == effective_store_id))
            for inv in inv_res.scalars().all():
                local_stock_map[inv.productId] = int(inv.stock or 0)

        # Fetch order items from the last 30 days
        thirty_days_ago = datetime.utcnow() - timedelta(days=30)
        items_stmt = select(OrderItem, Order.createdAt).join(Order, OrderItem.orderId == Order.id).where(
            Order.status.in_([OrderStatus.DELIVERED, OrderStatus.SHIPPED, OrderStatus.PACKED, OrderStatus.CONFIRMED]),
            Order.createdAt >= thirty_days_ago
        )
        if effective_store_id and effective_store_id.lower() != 'all':
            # Check if store has orders; if not, fall back to all orders for velocity
            store_orders_cnt = (await db.execute(select(func.count()).select_from(Order).where(Order.storeId == effective_store_id))).scalar() or 0
            if store_orders_cnt > 0:
                items_stmt = items_stmt.where(Order.storeId == effective_store_id)
        items_res = await db.execute(items_stmt)
        order_items = items_res.all()

        product_sales_map = {}
        for item, o_created_at in order_items:
            if not item.productId:
                continue
            day = o_created_at.weekday()  # Monday is 0, Sunday is 6
            # Weekend definition: Friday (4), Saturday (5), Sunday (6)
            is_weekend = day in [4, 5, 6]

            if item.productId not in product_sales_map:
                product_sales_map[item.productId] = {"totalQty": 0, "weekdayQty": 0, "weekendQty": 0}

            product_sales_map[item.productId]["totalQty"] += item.quantity
            if is_weekend:
                product_sales_map[item.productId]["weekendQty"] += item.quantity
            else:
                product_sales_map[item.productId]["weekdayQty"] += item.quantity

        forecast_list = []
        for p in products:
            p_stock = local_stock_map.get(p.id, p.stock) if (storeId and storeId.lower() != 'all') else p.stock
            sales = product_sales_map.get(p.id, {"totalQty": 0, "weekdayQty": 0, "weekendQty": 0})

            # Calculate velocities
            daily_velocity = round(sales["totalQty"] / 30.0, 2)
            weekday_velocity = round(sales["weekdayQty"] / 16.0, 2) # 16 weekdays in 30 days
            weekend_velocity = round(sales["weekendQty"] / 14.0, 2) # 14 weekend days in 30 days

            # Fallbacks simulated velocity for sparse items (Demo mode parity)
            if sales["totalQty"] == 0:
                name_lower = p.name.lower()
                if "milk" in name_lower or "dairy" in name_lower:
                    daily_velocity = 6.4
                    weekday_velocity = 4.2
                    weekend_velocity = 8.9
                elif "egg" in name_lower or "bread" in name_lower:
                    daily_velocity = 4.8
                    weekday_velocity = 3.0
                    weekend_velocity = 6.9
                elif "potato" in name_lower or "tomato" in name_lower or "onion" in name_lower:
                    daily_velocity = 3.5
                    weekday_velocity = 2.8
                    weekend_velocity = 4.3
                elif "chips" in name_lower or "snack" in name_lower or "coke" in name_lower:
                    daily_velocity = 2.9
                    weekday_velocity = 1.8
                    weekend_velocity = 4.2
                else:
                    hash_val = sum(ord(c) for c in p.id)
                    daily_velocity = round(0.2 + (hash_val % 10) / 10.0, 2)
                    weekday_velocity = round(daily_velocity * 0.8, 2)
                    weekend_velocity = round(daily_velocity * 1.25, 2)

            weekend_boost = round(weekend_velocity / weekday_velocity, 2) if weekday_velocity > 0 else 1.0
            days_remaining = max(0, int(p_stock / daily_velocity)) if daily_velocity > 0 else 999
            
            is_at_risk = days_remaining <= 6 or p_stock <= p.minStock
            raw_reorder = daily_velocity * 14
            recommended_reorder = max(50, int(math.ceil(raw_reorder / 10.0) * 10)) if is_at_risk else 0

            reorder_by_day = "N/A"
            suggestion = "Stock levels healthy."

            if is_at_risk:
                if p_stock == 0:
                    reorder_by_day = "TODAY"
                    suggestion = f"🔴 Out of stock! Reorder {recommended_reorder} units immediately."
                elif days_remaining <= 1:
                    reorder_by_day = "TODAY"
                    suggestion = f"🚨 Critical: Stock runs out in 1 day. Reorder {recommended_reorder} units today."
                else:
                    days_of_week = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
                    target_date = datetime.utcnow() + timedelta(days=max(1, days_remaining - 1))
                    reorder_by_day = days_of_week[target_date.weekday()]

                    if weekend_boost >= 1.5:
                        reorder_by_day = "Thursday"
                        suggestion = f"⚠️ High weekend sales (velocity increases {weekend_boost}x)! Reorder {recommended_reorder} units before Friday."
                    else:
                        suggestion = f"Reorder {recommended_reorder} units before {reorder_by_day} (stock depleting in {days_remaining} days)."

            forecast_list.append({
                "id": p.id,
                "name": p.name,
                "slug": p.slug,
                "imageUrl": p.imageUrl,
                "stock": p_stock,
                "minStock": p.minStock,
                "costPrice": p.costPrice or round(p.price * 0.75, 2),
                "price": float(p.price),
                "category": {
                    "id": p.category.id,
                    "name": p.category.name,
                    "slug": p.category.slug
                } if p.category else None,
                "salesVelocity": daily_velocity,
                "weekdayVelocity": weekday_velocity,
                "weekendVelocity": weekend_velocity,
                "weekendBoost": weekend_boost,
                "daysRemaining": days_remaining,
                "recommendedReorder": recommended_reorder,
                "reorderByDay": reorder_by_day,
                "suggestion": suggestion,
                "isAtRisk": is_at_risk,
                "revenueAtRisk": round(p.price * recommended_reorder, 2) if is_at_risk else 0.0
            })

        # Sort: At-risk items with soonest depletion first, then by velocity descending
        forecast_list.sort(key=lambda x: (not x["isAtRisk"], x["daysRemaining"] if x["isAtRisk"] else -x["salesVelocity"]))

        items_at_risk = len([f for f in forecast_list if f["isAtRisk"]])
        total_rev_at_risk = sum(f["revenueAtRisk"] for f in forecast_list)
        average_velocity = round(sum(f["salesVelocity"] for f in forecast_list) / len(forecast_list), 2) if forecast_list else 0.0

        return {
            "forecast": forecast_list,
            "metrics": {
                "itemsAtRisk": items_at_risk,
                "totalRevenueAtRisk": total_rev_at_risk,
                "averageVelocity": average_velocity
            }
        }
    except Exception as e:
        logger.error(f"Failed to generate inventory forecast: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate inventory forecast: {str(e)}")


@router.get("/me")
async def get_admin_me(
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get current logged in admin info and assigned store/hub.
    """
    admin_id = _get_admin_attr(current_admin, "id")
    admin_name = _get_admin_attr(current_admin, "name")
    admin_email = _get_admin_attr(current_admin, "email")
    admin_phone = _get_admin_attr(current_admin, "phone")
    admin_role = _get_admin_attr(current_admin, "role")
    admin_store = _get_admin_attr(current_admin, "assignedStoreId")

    store_name = None
    if admin_store:
        st_res = await db.execute(select(DarkStore).where(DarkStore.id == admin_store))
        store_obj = st_res.scalars().first()
        if store_obj:
            store_name = store_obj.name

    return {
        "user": {
            "id": admin_id,
            "name": admin_name,
            "email": admin_email,
            "phone": admin_phone,
            "role": admin_role.value if hasattr(admin_role, 'value') else str(admin_role or "ADMIN"),
            "assignedStoreId": admin_store,
        },
        "assignedStoreId": admin_store,
        "storeName": store_name
    }


@router.get("/riders")
async def get_admin_riders(
    storeId: Optional[str] = None,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get active delivery riders/partners for order assignment.
    """
    stmt = select(User).where(User.role == Role.DELIVERY)
    effective_store = resolve_effective_admin_store(current_admin, storeId)
    if effective_store and effective_store.lower() != 'all':
        stmt = stmt.where(User.assignedStoreId == effective_store)
    stmt = stmt.order_by(User.name.asc())

    res = await db.execute(stmt)
    riders = res.scalars().all()

    # Compute active orders count for each rider
    rider_ids = [r.id for r in riders]
    active_counts_map = {}
    if rider_ids:
        active_stmt = select(
            Order.deliveryUserId,
            func.count(Order.id)
        ).where(
            and_(
                Order.deliveryUserId.in_(rider_ids),
                Order.status.notin_([OrderStatus.DELIVERED, OrderStatus.CANCELLED])
            )
        ).group_by(Order.deliveryUserId)
        active_res = await db.execute(active_stmt)
        for d_uid, count_val in active_res.all():
            active_counts_map[d_uid] = int(count_val or 0)

    return {
        "success": True,
        "riders": [
            {
                "id": r.id,
                "name": r.name or "Delivery Partner",
                "phone": r.phone or "",
                "role": r.role.value if hasattr(r.role, 'value') else str(r.role),
                "assignedStoreId": r.assignedStoreId,
                "activeOrdersCount": active_counts_map.get(r.id, 0),
                "liveLat": float(r.liveLat) if r.liveLat is not None else None,
                "liveLng": float(r.liveLng) if r.liveLng is not None else None,
                "gpsUpdatedAt": to_iso_utc(r.updatedAt) if (r.liveLat is not None and r.liveLng is not None) else None,
            } for r in riders
        ]
    }


@router.get("/users/{user_id}/addresses")
async def get_admin_user_addresses(
    user_id: str,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get addresses saved by a specific user for admin support.
    """
    stmt = select(Address).where(Address.userId == user_id).order_by(desc(Address.createdAt))
    res = await db.execute(stmt)
    addresses = res.scalars().all()
    return [
        {
            "id": a.id,
            "userId": a.userId,
            "label": a.label,
            "houseNo": a.houseNo,
            "street": a.street,
            "area": a.area,
            "city": a.city,
            "pincode": a.pincode,
            "phone": a.phone,
            "lat": a.lat,
            "lng": a.lng,
            "isDefault": a.isDefault,
        } for a in addresses
    ]


@router.patch("/users/block")
async def block_user_alias(
    payload: dict = Body(...),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Block or unblock user account by payload { userId, isBlocked, blockReason }.
    """
    user_id = payload.get("userId") or payload.get("id")
    is_blocked = bool(payload.get("isBlocked", True))
    block_reason = payload.get("blockReason") or "Blocked by administrator"

    if not user_id:
        raise HTTPException(status_code=400, detail="userId is required")

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    user = res.scalars().first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == Role.ADMIN:
        raise HTTPException(status_code=400, detail="Administrator accounts cannot be blocked")
    admin_id = _get_admin_attr(current_admin, "id")
    if user.id == admin_id:
        raise HTTPException(status_code=400, detail="You cannot block your own admin account")

    user.isBlocked = is_blocked
    user.blockReason = block_reason if is_blocked else None
    user.blockedAt = datetime.utcnow() if is_blocked else None
    await db.commit()

    return {
        "success": True,
        "message": f"User {'blocked' if is_blocked else 'unblocked'} successfully",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "isBlocked": user.isBlocked,
            "blockReason": user.blockReason,
        }
    }


@router.patch("/users")
async def admin_update_user(
    payload: dict = Body(...),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    H19 FIX: Admin updates user details (role, name, phone, assignedStoreId).
    Includes safeguard to prevent downgrading master/superadmin accounts.
    """
    user_id = payload.get("userId") or payload.get("id")
    if not user_id:
        raise HTTPException(status_code=400, detail="Missing required userId")

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    user = res.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    name = payload.get("name")
    phone = payload.get("phone")
    role_str = payload.get("role")
    assigned_store_id = payload.get("assignedStoreId")

    if name:
        user.name = str(name).strip()
    if phone:
        user.phone = str(phone).strip()
    if "assignedStoreId" in payload:
        user.assignedStoreId = assigned_store_id if assigned_store_id else None

    if role_str:
        allowed_roles = [r.value for r in Role]
        if role_str not in allowed_roles:
            raise HTTPException(status_code=400, detail=f"Invalid role. Allowed: {allowed_roles}")

        # Root admin downgrade safeguard
        is_root_admin = (
            user.email in ["hardiksachan26@gmail.com", "yuvrajyadavgtm26@gmail.com"]
            or (user.phone and ("7054470303" in user.phone or "9170942500" in user.phone))
        )
        if is_root_admin and role_str != Role.ADMIN.value:
            raise HTTPException(status_code=403, detail="Root Admin accounts cannot be downgraded")

        user.role = Role(role_str)

    user.updatedAt = datetime.utcnow()
    await db.commit()
    await db.refresh(user)

    return {
        "success": True,
        "message": "User details updated successfully",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role.value if hasattr(user.role, "value") else str(user.role),
            "assignedStoreId": user.assignedStoreId
        }
    }


@router.post("/users")
@router.post("/users/password")
async def admin_set_user_password(
    payload: dict = Body(...),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    H20 FIX: Admin sets or resets password for staff/worker/customer accounts.
    Syncs password across all alternate phone representations.
    """
    from routers.auth import hash_password

    action = payload.get("action")
    user_id = payload.get("userId") or payload.get("id")
    password = payload.get("password")

    # 1. Staff / Rider Account Creation / Promotion Flow
    if action == "create" or payload.get("isCreate") or (not user_id and payload.get("phone")):
        phone = payload.get("phone")
        if not phone or not password:
            raise HTTPException(status_code=400, detail="Phone and password are required")
        if len(str(password)) < 6:
            raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

        clean_phone = re.sub(r"\D", "", str(phone))[-10:]
        if len(clean_phone) != 10:
            raise HTTPException(status_code=400, detail="Please enter a valid 10-digit mobile number")

        new_hash = hash_password(str(password))
        role_str = str(payload.get("role") or "DELIVERY").upper().strip()
        assigned_store_id = payload.get("assignedStoreId") or None
        name = (payload.get("name") or "").strip() or f"Rider {clean_phone[-4:]}"
        email = (payload.get("email") or "").strip().lower() or f"{clean_phone}@users.fastkirana.in"

        patterns = [clean_phone, f"+91{clean_phone}", f"91{clean_phone}", email]
        stmt = select(User).where(or_(User.phone.in_(patterns), User.email.in_(patterns)))
        res = await db.execute(stmt)
        existing_user = res.scalars().first()

        target_role = Role(role_str) if role_str in Role.__members__ else Role.DELIVERY

        if existing_user:
            existing_user.name = name
            existing_user.role = target_role
            existing_user.assignedStoreId = assigned_store_id
            existing_user.passwordHash = new_hash
            existing_user.updatedAt = datetime.utcnow()
            await db.commit()
            await db.refresh(existing_user)
            return {
                "success": True,
                "message": "Existing account updated to staff/rider successfully!",
                "userId": existing_user.id
            }
        else:
            new_id = f"c_{uuid.uuid4().hex[:24]}"
            new_user = User(
                id=new_id,
                name=name,
                phone=clean_phone,
                email=email,
                role=target_role,
                assignedStoreId=assigned_store_id,
                passwordHash=new_hash,
                createdAt=datetime.utcnow(),
                updatedAt=datetime.utcnow()
            )
            db.add(new_user)
            await db.commit()
            await db.refresh(new_user)
            return {
                "success": True,
                "message": "Staff / Rider created successfully!",
                "userId": new_user.id
            }

    # 2. Existing Password Reset Flow
    if not user_id or not password:
        raise HTTPException(status_code=400, detail="userId and password are required")

    if len(str(password)) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    user = res.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    new_hash = hash_password(str(password))

    # If user has phone, sync to all matching phone accounts
    if user.phone:
        raw_digits = re.sub(r"\D", "", user.phone)[-10:]
        phone_variants = [user.phone, raw_digits, f"+91{raw_digits}"]
        sync_stmt = (
            update(User)
            .where(
                or_(
                    User.id == user.id,
                    User.phone.in_(phone_variants),
                    User.email == f"wa-{raw_digits}@fastkirana.com"
                )
            )
            .values(passwordHash=new_hash, updatedAt=datetime.utcnow())
        )
        await db.execute(sync_stmt)
    else:
        user.passwordHash = new_hash
        user.updatedAt = datetime.utcnow()

    await db.commit()

    return {
        "success": True,
        "message": f"Password updated successfully for user {user.name or user.email or user.phone}"
    }


@router.post("/orders/sync-cashfree")
@router.post("/orders/sync-razorpay")
@router.post("/orders/{order_id}/verify-payment")
async def admin_sync_cashfree_order(
    payload: dict = Body(default={}),
    order_id: Optional[str] = None,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Reconcile pending order with Cashfree payment gateway.
    NEVER blindly marks order as PAID unless Cashfree explicitly confirms PAID status
    or admin provides manual_override=True.
    Synchronizes both sub-orders atomically if this is a combined order.
    """
    import httpx
    import re
    from config import settings
    from routers.cashfree_router import CASHFREE_BASE_URL, _get_cashfree_headers

    req_order_id = order_id or payload.get("orderId") or payload.get("order_id")
    payment_id = payload.get("paymentId") or payload.get("payment_id") or payload.get("cfPaymentId")
    manual_override = bool(payload.get("manual_override") or payload.get("manualOverride"))

    if not req_order_id and not payment_id:
        raise HTTPException(status_code=400, detail="Either orderId or paymentId is required")

    target_order = None
    if req_order_id:
        clean_oid = str(req_order_id).strip()
        stmt = select(Order).where(or_(Order.id == clean_oid, Order.readableId == clean_oid))
        res = await db.execute(stmt)
        target_order = res.scalars().first()

    if not target_order and payment_id:
        stmt = select(Order).where(Order.notes.ilike(f"%{payment_id}%"))
        res = await db.execute(stmt)
        target_order = res.scalars().first()

    if not target_order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Fetch companion orders if combined
    companion_orders = []
    if target_order.combinedId:
        comb_stmt = select(Order).where(Order.combinedId == target_order.combinedId)
        comb_res = await db.execute(comb_stmt)
        companion_orders = comb_res.scalars().all()
    if not companion_orders:
        companion_orders = [target_order]

    now_dt = datetime.utcnow()

    # Manual admin override branch
    if manual_override:
        admin_id_str = getattr(current_admin, "id", "admin")
        for o in companion_orders:
            o.paymentStatus = PaymentStatus.PAID
            o.paymentMethod = PaymentMethod.UPI
            override_note = f"Admin Manual Verification (by {admin_id_str})"
            if not o.notes or "Admin Manual Verification" not in o.notes:
                o.notes = f"{o.notes} | {override_note}" if o.notes else override_note
            if o.status in [OrderStatus.PENDING, OrderStatus.ADMIN_PENDING]:
                o.status = OrderStatus.CONFIRMED
            o.updatedAt = now_dt
        await db.commit()

        for o in companion_orders:
            try:
                status_evt = {
                    "event": "STATUS_UPDATE",
                    "orderId": o.id,
                    "status": o.status.value,
                    "restaurantId": o.restaurantId,
                    "order": {
                        "id": o.id,
                        "readableId": o.readableId,
                        "status": o.status.value,
                        "restaurantId": o.restaurantId,
                        "total": float(o.total),
                        "paymentStatus": o.paymentStatus.value,
                        "updatedAt": o.updatedAt.isoformat() if o.updatedAt else now_dt.isoformat()
                    }
                }
                await manager.broadcast_to_channel("general", status_evt)
                await manager.broadcast_to_channel(f"order_{o.id}", status_evt)
                if o.restaurantId:
                    await manager.broadcast_to_channel(f"restaurant_{o.restaurantId}", status_evt)
            except Exception:
                pass

        return {"success": True, "message": f"Order #{target_order.readableId or target_order.id} manually verified and marked PAID by admin."}

    # Query Cashfree PG
    headers = _get_cashfree_headers()
    candidate_ids = []
    if payment_id:
        candidate_ids.append(payment_id)
    if req_order_id:
        candidate_ids.append(req_order_id)
    candidate_ids.append(target_order.id)
    if target_order.readableId:
        candidate_ids.append(target_order.readableId)
        base_rid = target_order.readableId.split("-")[0]
        if base_rid and base_rid != target_order.readableId:
            candidate_ids.append(base_rid)
    if target_order.combinedId:
        candidate_ids.append(target_order.combinedId)
    for co in companion_orders:
        if co.id not in candidate_ids:
            candidate_ids.append(co.id)
        if co.readableId and co.readableId not in candidate_ids:
            candidate_ids.append(co.readableId)

    cf_order = None
    successful_payment = None
    checked_ids = set()

    async with httpx.AsyncClient(timeout=10.0) as client:
        for cid in candidate_ids:
            if not cid:
                continue
            sanitized = re.sub(r"[^a-zA-Z0-9_-]", "_", str(cid).strip())[:45]
            if sanitized in checked_ids:
                continue
            checked_ids.add(sanitized)

            try:
                res = await client.get(f"{CASHFREE_BASE_URL}/orders/{sanitized}", headers=headers)
                if res.status_code == 200:
                    cf_data = res.json()
                    if cf_data.get("order_status") == "PAID":
                        cf_order = cf_data
                        break
                    elif not cf_order:
                        cf_order = cf_data
            except Exception as e:
                logger.warning(f"Error checking Cashfree order {sanitized}: {e}")

            try:
                p_res = await client.get(f"{CASHFREE_BASE_URL}/orders/{sanitized}/payments", headers=headers)
                if p_res.status_code == 200:
                    payments = p_res.json()
                    sp = next((p for p in payments if p.get("payment_status") == "SUCCESS"), None)
                    if sp:
                        successful_payment = sp
                        break
            except Exception as e:
                logger.warning(f"Error checking Cashfree payments for {sanitized}: {e}")

    is_paid = (cf_order and cf_order.get("order_status") == "PAID") or (successful_payment is not None)

    if not is_paid:
        cf_status = cf_order.get("order_status") if cf_order else "NOT FOUND / UNPAID"
        raise HTTPException(
            status_code=400,
            detail=f"Cashfree reports order is {cf_status}. No successful online payment found. Order cannot be marked PAID."
        )

    # Online payment is genuine and confirmed on Cashfree! Mark all companion orders as PAID!
    cf_payment_id = str(successful_payment.get("cf_payment_id", "")) if successful_payment else str(cf_order.get("cf_order_id", ""))
    cf_note = f"Cashfree PG Paid (Ref: {cf_payment_id})"

    for o in companion_orders:
        o.paymentStatus = PaymentStatus.PAID
        o.paymentMethod = PaymentMethod.UPI
        if not o.notes or "Cashfree PG Paid" not in o.notes:
            o.notes = f"{o.notes} | {cf_note}" if o.notes else cf_note
        if o.status in [OrderStatus.PENDING, OrderStatus.ADMIN_PENDING]:
            o.status = OrderStatus.CONFIRMED
        o.updatedAt = now_dt

    await db.commit()

    # Broadcast WebSocket updates for all companion orders
    for o in companion_orders:
        try:
            status_evt = {
                "event": "STATUS_UPDATE",
                "orderId": o.id,
                "status": o.status.value,
                "restaurantId": o.restaurantId,
                "order": {
                    "id": o.id,
                    "readableId": o.readableId,
                    "status": o.status.value,
                    "restaurantId": o.restaurantId,
                    "total": float(o.total),
                    "paymentStatus": o.paymentStatus.value,
                    "updatedAt": o.updatedAt.isoformat() if o.updatedAt else now_dt.isoformat()
                }
            }
            await manager.broadcast_to_channel("general", status_evt)
            await manager.broadcast_to_channel(f"order_{o.id}", status_evt)
            if o.restaurantId:
                await manager.broadcast_to_channel(f"restaurant_{o.restaurantId}", status_evt)
        except Exception:
            pass

    return {
        "success": True,
        "message": f"Order #{target_order.readableId or target_order.id} payment verified on Cashfree. Marked as PAID.",
        "cfPaymentId": cf_payment_id,
        "ordersUpdated": [o.readableId or o.id for o in companion_orders]
    }


@router.get("/reports/orders")
async def get_admin_detailed_orders_report(
    startDate: Optional[str] = None,
    endDate: Optional[str] = None,
    storeId: Optional[str] = None,
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Get detailed breakdown of orders with customers and financial totals.
    """
    stmt = select(Order).options(selectinload(Order.user), selectinload(Order.address))
    if storeId and storeId.lower() != 'all':
        stmt = stmt.where(Order.storeId == storeId)
    if startDate:
        try:
            s_date = datetime.strptime(startDate, "%Y-%m-%d")
            stmt = stmt.where(Order.createdAt >= s_date)
        except Exception:
            pass
    if endDate:
        try:
            e_date = datetime.strptime(endDate, "%Y-%m-%d") + timedelta(days=1)
            stmt = stmt.where(Order.createdAt < e_date)
        except Exception:
            pass

    stmt = stmt.order_by(desc(Order.createdAt)).limit(500)
    res = await db.execute(stmt)
    orders = res.scalars().all()

    return {
        "orders": [
            {
                "id": o.id,
                "readableId": o.readableId,
                "status": o.status.value if hasattr(o.status, 'value') else str(o.status),
                "total": float(o.total),
                "subtotal": float(o.subtotal),
                "discount": float(o.discount),
                "deliveryFee": float(o.deliveryFee),
                "taxes": float(o.taxes),
                "miscFee": float(o.miscFee),
                "paymentMethod": o.paymentMethod.value if hasattr(o.paymentMethod, 'value') else str(o.paymentMethod),
                "paymentStatus": o.paymentStatus.value if hasattr(o.paymentStatus, 'value') else str(o.paymentStatus),
                "createdAt": o.createdAt.isoformat() if o.createdAt else None,
                "shopName": o.shopName,
                "customerName": o.user.name if o.user else "Customer",
                "customerPhone": o.user.phone if o.user else "",
            } for o in orders
        ]
    }


superadmin_router = APIRouter(prefix="/superadmin", tags=["Superadmin Dashboard"])

@superadmin_router.get("/stats")
async def get_superadmin_stats(
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Superadmin overview stats across all DarkStore hubs, staff, and multi-tenant stores.
    """
    now = datetime.utcnow()
    # IST midnight offset
    ist_now = now + timedelta(hours=5, minutes=30)
    ist_start = datetime(ist_now.year, ist_now.month, ist_now.day)
    start_of_today = ist_start - timedelta(hours=5, minutes=30)

    # 1. Fetch dark stores
    stores_stmt = select(DarkStore).order_by(DarkStore.createdAt.desc())
    stores_res = await db.execute(stores_stmt)
    stores = stores_res.scalars().all()

    # 2. Today's orders
    today_agg_stmt = select(
        func.coalesce(func.sum(Order.total), 0.0),
        func.count(Order.id)
    ).where(and_(
        Order.createdAt >= start_of_today,
        Order.status != OrderStatus.CANCELLED
    ))
    today_total, today_count = (await db.execute(today_agg_stmt)).first() or (0.0, 0)

    # 3. Delivered orders
    del_agg_stmt = select(
        func.coalesce(func.sum(Order.total), 0.0),
        func.count(Order.id)
    ).where(and_(
        Order.createdAt >= start_of_today,
        Order.status == OrderStatus.DELIVERED
    ))
    del_total, del_count = (await db.execute(del_agg_stmt)).first() or (0.0, 0)

    # 4. Store-wise sales
    store_sales_stmt = select(
        Order.storeId,
        func.count(Order.id).label("orderCount"),
        func.coalesce(func.sum(case((Order.status != OrderStatus.CANCELLED, Order.total), else_=0.0)), 0.0).label("totalSales"),
        func.coalesce(func.sum(case((Order.status == OrderStatus.DELIVERED, Order.total), else_=0.0)), 0.0).label("deliveredSales"),
        func.coalesce(func.sum(case((and_(Order.status != OrderStatus.DELIVERED, Order.status != OrderStatus.CANCELLED), 1), else_=0)), 0).label("activeOrders"),
        func.coalesce(func.sum(case((Order.status == OrderStatus.DELIVERED, 1), else_=0)), 0).label("deliveredOrders")
    ).where(Order.createdAt >= start_of_today).group_by(Order.storeId)
    store_sales_res = await db.execute(store_sales_stmt)
    store_sales_rows = store_sales_res.all()

    store_map = {s.id: s.name for s in stores}
    formatted_store_wise_sales = [
        {
            "storeId": row.storeId,
            "storeName": store_map.get(row.storeId, "Unassigned"),
            "orderCount": int(row.orderCount),
            "totalSales": float(row.totalSales),
            "deliveredSales": float(row.deliveredSales),
            "activeOrders": int(row.activeOrders),
            "deliveredOrders": int(row.deliveredOrders)
        }
        for row in store_sales_rows
    ]

    # 5. Staff list
    staff_stmt = select(User).where(User.role != Role.USER).order_by(User.createdAt.desc())
    staff_res = await db.execute(staff_stmt)
    staff_list = staff_res.scalars().all()

    formatted_staff = [
        {
            "id": s.id,
            "name": s.name,
            "phone": s.phone,
            "email": s.email,
            "role": s.role.value if hasattr(s.role, "value") else str(s.role),
            "assignedStoreId": s.assignedStoreId,
            "storeName": store_map.get(s.assignedStoreId, s.assignedStoreId or "Unassigned"),
            "assignedRestaurantId": s.assignedRestaurantId
        }
        for s in staff_list
    ]

    return {
        "combined": {
            "todaySales": float(today_total),
            "todayNetRevenue": float(del_total),
            "todayOrders": int(today_count),
            "todayDeliveredOrders": int(del_count),
            "totalStaff": len(staff_list),
            "totalStores": len(stores),
        },
        "stores": [
            {
                "id": s.id,
                "name": s.name,
                "isActive": s.isActive,
                "groceryOpen": s.groceryOpen,
                "latitude": s.latitude,
                "longitude": s.longitude,
                "deliveryRadiusKm": s.deliveryRadiusKm,
            }
            for s in stores
        ],
        "storeWiseSales": formatted_store_wise_sales,
        "staff": formatted_staff,
    }


# ============================================================
# 3-PILLAR DAILY FINANCE & CASH RECONCILIATION API
# ============================================================
@router.get("/finance/daily")
async def get_daily_finance_reconciliation(
    date_str: Optional[str] = Query(None, alias="date"),
    storeId: Optional[str] = Query(None),
    current_admin: Any = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    3-Pillar Daily Finance & Reconciliation:
    1. Bank / Cashfree Online Total
    2. Counter Cash (Galla) Total
    3. Rider Cash In-Hand (Pending Settlement)
    Plus detailed audit ledger of every transaction and who verified it.
    """
    # 1. Parse target date in IST (UTC + 5:30)
    now_utc = datetime.utcnow()
    now_ist = now_utc + timedelta(hours=5, minutes=30)

    if date_str:
        try:
            target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            target_date = now_ist.date()
    else:
        target_date = now_ist.date()

    # Convert IST day range back to UTC for database queries
    ist_start = datetime.combine(target_date, time.min)
    ist_end = datetime.combine(target_date, time.max)
    utc_start = ist_start - timedelta(hours=5, minutes=30)
    utc_end = ist_end - timedelta(hours=5, minutes=30)

    # 2. Build base query for orders
    order_stmt = select(Order).options(
        selectinload(Order.user),
        selectinload(Order.deliveryUser)
    ).where(
        Order.createdAt >= utc_start,
        Order.createdAt <= utc_end
    )

    effective_store = resolve_effective_admin_store(current_admin, storeId)
    if effective_store and effective_store.lower() != "all":
        order_stmt = order_stmt.where(Order.storeId == effective_store)

    order_stmt = order_stmt.order_by(desc(Order.createdAt))
    order_res = await db.execute(order_stmt)
    all_orders = order_res.scalars().all()

    # 3. Parallel Cashfree API Check for Online Orders
    cashfree_paid_ids = set()
    try:
        from routers.cashfree_router import _get_cashfree_headers, CASHFREE_BASE_URL
        headers = _get_cashfree_headers()
        import httpx

        # Only check Cashfree for non-COD, non-cancelled orders
        eligible_cf_orders = [
            o for o in all_orders 
            if str(getattr(o.paymentMethod, "value", o.paymentMethod)).upper() != "COD"
            and str(getattr(o.status, "value", o.status)).upper() != "CANCELLED"
            and "Doorstep UPI" not in str(o.notes or "")
            and "QR Scan" not in str(o.notes or "")
            and "Rider QR" not in str(o.notes or "")
        ]

        async def _check_cf(client, o):
            candidate_ids = [o.id, o.readableId]
            if o.combinedId:
                candidate_ids.append(o.combinedId)
            if o.readableId and "-" in o.readableId:
                candidate_ids.append(o.readableId.split("-")[0])

            for cid in candidate_ids:
                if not cid:
                    continue
                try:
                    res = await client.get(f"{CASHFREE_BASE_URL}/orders/{cid}", headers=headers)
                    if res.status_code == 200:
                        data = res.json()
                        if data.get("order_status") == "PAID":
                            return o.id
                except Exception:
                    pass
            return None

        async with httpx.AsyncClient(timeout=6.0) as client:
            cf_tasks = [_check_cf(client, o) for o in eligible_cf_orders]
            cf_results = await asyncio.gather(*cf_tasks)
            for cid in cf_results:
                if cid:
                    cashfree_paid_ids.add(cid)
    except Exception as cf_err:
        logger.warning(f"Could not batch check Cashfree status: {cf_err}")

    # 4. Categorize transactions and compute metrics
    cashfree_online_total = 0.0
    cashfree_online_count = 0

    rider_qr_total = 0.0
    rider_qr_count = 0

    counter_cash_total = 0.0
    counter_cash_count = 0

    rider_cash_total = 0.0
    rider_cash_count = 0

    pending_cod_total = 0.0
    pending_cod_count = 0

    pending_online_total = 0.0
    pending_online_count = 0

    transactions = []

    for o in all_orders:
        tot = float(o.total or 0.0)
        p_status = str(o.paymentStatus.value if hasattr(o.paymentStatus, "value") else o.paymentStatus).upper()
        p_method = str(o.paymentMethod.value if hasattr(o.paymentMethod, "value") else o.paymentMethod).upper()
        o_status = str(o.status.value if hasattr(o.status, "value") else o.status).upper()
        notes = str(o.notes or "")
        is_doorstep_qr = "Doorstep UPI" in notes or "QR Scan" in notes or "Rider QR" in notes
        cf_tag_match = re.search(r"\[CF_ORDER:([^\]]+)\]", notes)
        cf_order_tag = cf_tag_match.group(1).strip() if cf_tag_match else None
        cf_ref_match = re.search(r"CF_([a-zA-Z0-9_-]+)", notes)
        cf_ref = cf_ref_match.group(1) if cf_ref_match else cf_order_tag
        is_in_cashfree = o.id in cashfree_paid_ids or "Cashfree PG" in notes or "CF_" in notes or "Cashfree Auto-Paid" in notes or bool(cf_order_tag)
        is_admin_verified = "Admin Verified" in notes
        admin_match = re.search(r"Admin Verified by (.+?)(?:\s*\||$)", notes)
        admin_verifier_name = admin_match.group(1).strip() if admin_match else "Admin"

        if o_status == "CANCELLED":
            verified_by = "Order Cancelled"
            category = "CANCELLED"
        elif p_status == "PAID" and is_doorstep_qr:
            rider_qr_total += tot
            rider_qr_count += 1
            category = "RIDER_QR"
            verified_by = f"Rider QR ({o.deliveryUser.name if o.deliveryUser else 'Rider'})"
        elif p_status == "PAID" and p_method != "COD":
            # Cashfree PG vs Counter Direct UPI
            if is_in_cashfree or cf_ref or is_admin_verified:
                cashfree_online_total += tot
                cashfree_online_count += 1
                category = "CASHFREE_ONLINE"
                if is_admin_verified:
                    verified_by = f"Cashfree Gateway (Admin: {admin_verifier_name})"
                elif cf_ref:
                    verified_by = f"Cashfree Gateway ✓ (CF_{cf_ref})"
                elif is_in_cashfree:
                    verified_by = "Cashfree Gateway ✓ (Auto)"
                else:
                    verified_by = "Cashfree Gateway (Verified)"
            else:
                counter_cash_total += tot
                counter_cash_count += 1
                category = "COUNTER_CASH"
                verified_by = "Counter / Direct UPI (Galla)"
        elif p_status == "PAID" and p_method == "COD":
            if o.cashSettledToAdmin:
                counter_cash_total += tot
                counter_cash_count += 1
                category = "COUNTER_CASH"
                verified_by = f"Settled to Counter (via {o.deliveryUser.name})" if o.deliveryUser else "Settled to Counter"
            elif o_status == "DELIVERED":
                rider_cash_total += tot
                rider_cash_count += 1
                category = "RIDER_CASH"
                verified_by = f"Rider Cash ({o.deliveryUser.name if o.deliveryUser else 'Rider'})"
            else:
                counter_cash_total += tot
                counter_cash_count += 1
                category = "COUNTER_CASH"
                verified_by = "Counter Cash (Walk-in)"
        else:
            # Payment status PENDING / FAILED
            if p_method == "COD":
                if o_status == "DELIVERED":
                    # Delivered but cash settlement pending
                    rider_cash_total += tot
                    rider_cash_count += 1
                    category = "RIDER_CASH"
                    verified_by = f"Rider Cash ({o.deliveryUser.name if o.deliveryUser else 'Rider'})"
                elif o_status in ["CONFIRMED", "PREPARING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY"]:
                    pending_cod_total += tot
                    pending_cod_count += 1
                    category = "PENDING_DELIVERY"
                    verified_by = f"COD via {o.deliveryUser.name} (On Way)" if o.deliveryUser else "COD at Doorstep"
                else:
                    pending_cod_total += tot
                    pending_cod_count += 1
                    category = "PENDING_DELIVERY"
                    verified_by = "COD (Awaiting Dispatch)"
            else:
                pending_online_total += tot
                pending_online_count += 1
                category = "PENDING_ONLINE"
                verified_by = "Awaiting Cashfree Payment"

        # Format readable created time in IST
        order_ist = o.createdAt + timedelta(hours=5, minutes=30) if o.createdAt else None
        time_ist_str = order_ist.strftime("%I:%M %p") if order_ist else ""

        transactions.append({
            "id": o.id,
            "readableId": str(o.readableId or o.id[-6:]).upper(),
            "createdAt": to_iso_utc(o.createdAt),
            "timeStr": time_ist_str,
            "total": tot,
            "customerName": o.user.name if o.user else "Customer",
            "customerPhone": o.user.phone if o.user else "",
            "shopName": o.shopName or ("FastKirana Grocery" if not o.restaurantId else "Restaurant"),
            "paymentMethod": p_method,
            "paymentStatus": p_status,
            "orderStatus": o_status,
            "category": category,
            "verifiedBy": verified_by,
            "riderName": o.deliveryUser.name if o.deliveryUser else None,
            "deliveryUserId": o.deliveryUserId,
            "cashSettled": bool(o.cashSettledToAdmin),
            "cashSettledAt": to_iso_utc(o.cashSettledAt) if o.cashSettledAt else None,
        })

    # 4. Fetch Active Riders & their In-Hand Cash
    rider_query = select(User).options(selectinload(User.riderWallet)).where(
        User.role == Role.DELIVERY
    )
    if effective_store and effective_store.lower() != "all":
        rider_query = rider_query.where(User.assignedStoreId == effective_store)

    rider_res = await db.execute(rider_query)
    riders = rider_res.scalars().all()

    rider_summary = []
    for r in riders:
        wallet = r.riderWallet
        cash_in_hand = float(wallet.cashInHand) if wallet else 0.0

        # Today's delivered orders for this rider matched by deliveryUserId
        r_del_orders = [
            t for t in transactions
            if t.get("deliveryUserId") == r.id and t.get("orderStatus") == "DELIVERED"
        ]
        today_cash = sum(
            t["total"] for t in r_del_orders
            if t.get("paymentMethod") == "COD" and not t.get("cashSettled")
        )

        if cash_in_hand > 0 or len(r_del_orders) > 0:
            rider_summary.append({
                "id": r.id,
                "name": r.name or "Rider",
                "phone": r.phone or "",
                "cashInHand": cash_in_hand,
                "todayCashCollected": round(today_cash, 2),
                "todayDeliveredCount": len(r_del_orders),
                "todayDeliveredTotal": sum(t["total"] for t in r_del_orders),
            })

    online_bank_total = cashfree_online_total + rider_qr_total
    online_order_count = cashfree_online_count + rider_qr_count
    total_reconciled = online_bank_total + counter_cash_total + rider_cash_total

    return {
        "date": target_date.strftime("%Y-%m-%d"),
        "isToday": (target_date == now_ist.date()),
        "summary": {
            "cashfreeOnlineTotal": round(cashfree_online_total, 2),
            "cashfreeOnlineCount": cashfree_online_count,
            "riderQrTotal": round(rider_qr_total, 2),
            "riderQrCount": rider_qr_count,
            "onlineBankTotal": round(online_bank_total, 2),
            "onlineOrderCount": online_order_count,
            "counterCashTotal": round(counter_cash_total, 2),
            "counterCashCount": counter_cash_count,
            "riderCashTotal": round(rider_cash_total, 2),
            "riderCashCount": rider_cash_count,
            "pendingCodTotal": round(pending_cod_total, 2),
            "pendingCodCount": pending_cod_count,
            "pendingOnlineTotal": round(pending_online_total, 2),
            "pendingOnlineCount": pending_online_count,
            "totalReconciled": round(total_reconciled, 2),
            "totalOrdersCount": len(all_orders),
        },
        "riders": rider_summary,
        "transactions": transactions,
    }


# ============================================================
# HOME SCREEN SECTIONS MANAGER (SERVER-DRIVEN UI)
# ============================================================

@router.get("/home-layout")
async def admin_get_home_layout(
    current_admin: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """Admin endpoint to fetch current home sections layout sequence."""
    import json
    from routers.public import DEFAULT_HOME_SECTIONS
    stmt = select(StoreSetting).where(StoreSetting.key == "home_sections_layout")
    res = await db.execute(stmt)
    row = res.scalars().first()
    if row and row.value:
        try:
            data = json.loads(row.value)
            if isinstance(data, dict) and "sections" in data:
                sections = sorted(data["sections"], key=lambda s: s.get("sortOrder", 999))
                return {"sections": sections}
        except Exception:
            pass
    return {"sections": DEFAULT_HOME_SECTIONS}


@router.post("/home-layout")
async def admin_save_home_layout(
    payload: Dict[str, Any] = Body(...),
    current_admin: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """Admin endpoint to save live home screen layout sequence."""
    import json
    sections = payload.get("sections")
    if not isinstance(sections, list) or len(sections) == 0:
        raise HTTPException(status_code=422, detail="Valid 'sections' list is required")

    payload_str = json.dumps({"sections": sections})
    stmt = select(StoreSetting).where(StoreSetting.key == "home_sections_layout")
    res = await db.execute(stmt)
    setting = res.scalars().first()

    if setting:
        setting.value = payload_str
        setting.updatedAt = datetime.utcnow()
    else:
        setting = StoreSetting(
            id=f"ss_{uuid.uuid4().hex[:16]}",
            key="home_sections_layout",
            value=payload_str,
            updatedAt=datetime.utcnow()
        )
        db.add(setting)

    await db.commit()
    return {"success": True, "layout": {"sections": sections}}


