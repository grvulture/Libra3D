import asyncio
import uuid

import server
import product_service


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = [dict(d) for d in (docs or [])]

    async def find_one(self, query=None, projection=None):
        query = query or {}
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    def find(self, query=None, projection=None):
        query = query or {}
        result = [dict(d) for d in self.docs if all(d.get(k) == v for k, v in query.items()) if not (isinstance(v, dict))]
        # naive filter for $ne
        filtered = []
        for d in self.docs:
            ok = True
            for k, v in query.items():
                if isinstance(v, dict) and "$ne" in v:
                    if d.get(k) == v["$ne"]:
                        ok = False
                elif d.get(k) != v:
                    ok = False
            if ok:
                filtered.append(dict(d))
        cursor = FakeCursor(filtered)
        return cursor

    async def insert_one(self, doc):
        new_doc = dict(doc)
        if "_id" not in new_doc:
            new_doc["_id"] = str(uuid.uuid4())
        self.docs.append(new_doc)
        return type("Result", (), {"inserted_id": new_doc["_id"]})()

    async def update_one(self, query, update):
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                for key, value in update.get("$set", {}).items():
                    doc[key] = value

    async def count_documents(self, query=None):
        query = query or {}
        count = 0
        for d in self.docs:
            ok = True
            for k, v in query.items():
                if d.get(k) != v:
                    ok = False
            if ok:
                count += 1
        return count


class FakeCursor:
    def __init__(self, docs):
        self.docs = [dict(d) for d in docs]

    async def to_list(self, limit=None):
        return [dict(d) for d in self.docs[:limit]] if limit else [dict(d) for d in self.docs]


class FakeDB:
    def __init__(self):
        self.products = FakeCollection()
        self.orders = FakeCollection()
        self.categories = FakeCollection()


def test_product_created_at_and_badge_from_orders(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    created = asyncio.run(product_service.create_product(db, {
        "name": "Badge Product",
        "category": "home-decor" if False else "home-decor",
        "price": 10,
        "material": "PLA",
    }))
    # category validation requires categories empty -> legacy allowed
    assert created["id"]
    assert created["created_at"] is not None
    assert created["bestSeller"] is False

    # insert non-cancelled order with quantity
    asyncio.run(db.orders.insert_one({
        "id": "o1",
        "status": "pending",
        "items": [{"product_id": created["id"], "quantity": 10}],
    }))
    enriched = asyncio.run(product_service.get_product(db, created["id"]))
    assert enriched["sold_quantity"] == 10
    assert enriched["bestSeller"] is True

    # cancelled order should not count
    asyncio.run(db.orders.insert_one({
        "id": "o2",
        "status": "cancelled",
        "items": [{"product_id": created["id"], "quantity": 5}],
    }))
    enriched2 = asyncio.run(product_service.get_product(db, created["id"]))
    assert enriched2["sold_quantity"] == 10
