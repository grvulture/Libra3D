import asyncio
import uuid

from fastapi import Response
from starlette.requests import Request

import auth
import category_service
import cloudinary_service
import server
import product_service


def _matches(doc, query):
    if not query:
        return True
    return all(doc.get(k) == v for k, v in query.items())


class FakeCollection:
    def __init__(self):
        self.docs = []

    async def find_one(self, query=None, projection=None):
        query = query or {}
        for doc in self.docs:
            if _matches(doc, query):
                return dict(doc)
        return None

    def find(self, query=None, projection=None):
        query = query or {}
        result = [dict(doc) for doc in self.docs if _matches(doc, query)]
        cursor = FakeCursor(result)
        return cursor

    async def insert_one(self, doc):
        new_doc = dict(doc)
        if "_id" not in new_doc:
            new_doc["_id"] = str(uuid.uuid4())
        self.docs.append(new_doc)
        return type("Result", (), {"inserted_id": new_doc["_id"]})()

    async def update_one(self, query, update):
        for doc in self.docs:
            if _matches(doc, query):
                for key, value in update.get("$set", {}).items():
                    doc[key] = value

    async def delete_one(self, query):
        for index, doc in enumerate(self.docs):
            if _matches(doc, query):
                del self.docs[index]
                return

    async def count_documents(self, query=None):
        query = query or {}
        return sum(1 for doc in self.docs if _matches(doc, query))


class FakeCursor:
    def __init__(self, docs):
        self.docs = [dict(d) for d in docs]
        self._sort = None
        self._skip = 0
        self._limit = None

    def sort(self, key, direction=1):
        self._sort = (key, direction == -1)
        return self

    def skip(self, value):
        self._skip = value
        return self

    def limit(self, value):
        self._limit = value
        return self

    async def to_list(self, limit=None):
        docs = list(self.docs)
        if self._sort:
            key, reverse = self._sort
            docs.sort(key=lambda d: d.get(key), reverse=reverse)
        start = self._skip
        end = None if self._limit is None else start + self._limit
        if limit is not None and (end is None or limit < end - start):
            end = start + limit
        return [dict(d) for d in docs[start:end]]


class FakeDB:
    def __init__(self):
        self.products = FakeCollection()
        self.users = FakeCollection()
        self.sessions = FakeCollection()
        self.categories = FakeCollection()


def make_request(cookies=None, csrf=None, method="POST"):
    headers = []
    if cookies:
        cookie_header = "; ".join(f"{key}={value}" for key, value in cookies.items())
        headers.append((b"cookie", cookie_header.encode()))
    if csrf:
        headers.append((b"x-csrf-token", csrf.encode()))
    return Request({"type": "http", "method": method, "path": "/", "headers": headers, "client": ("127.0.0.1", 1234)})


async def create_user(db, email, password, role):
    return await auth.create_user(db, email, password, role)


def test_public_categories_empty_returns_legacy_placeholders():
    db = FakeDB()
    result = asyncio.run(category_service.list_categories(db))
    assert any(item["id"] == "home-decor" for item in result)


def test_admin_category_authorization_and_create(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    support = asyncio.run(create_user(db, "support@example.com", "password123456", "support"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    support_token, support_csrf = asyncio.run(auth.create_session(db, support["_id"]))

    payload = {
        "name": {"el": "Νέα", "en": "New"},
        "blurb": {"el": "Περιγραφή", "en": "Description"},
        "image": "https://example.com/image.jpg",
    }

    unauth = make_request()
    try:
        asyncio.run(server.admin_create_category(payload, unauth))
    except Exception as exc:
        assert getattr(exc, "status_code", None) in (401, 403)
    else:
        raise AssertionError("expected auth error")

    support_request = make_request(cookies={auth.SESSION_COOKIE_NAME: support_token, auth.CSRF_COOKIE_NAME: support_csrf}, csrf=support_csrf)
    try:
        asyncio.run(server.admin_create_category(payload, support_request))
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 403
    else:
        raise AssertionError("expected 403")

    admin_request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
    created = asyncio.run(server.admin_create_category(server.CategoryCreate(**payload), admin_request))
    assert created["id"] == "new"
    assert created["name"]["el"] == "Νέα"

    # duplicate
    try:
        asyncio.run(server.admin_create_category(server.CategoryCreate(**payload), admin_request))
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 409
    else:
        raise AssertionError("expected duplicate")


def test_category_validation_requires_both_languages():
    db = FakeDB()
    try:
        asyncio.run(category_service.create_category(db, {
            "name": {"el": "Μόνο ελληνικά"},
            "blurb": {"el": "Περιγραφή", "en": "Description"},
            "image": "",
        }))
    except ValueError as exc:
        assert "requires both" in str(exc)
    else:
        raise AssertionError("expected validation error")


def test_product_validation_accepts_db_category():
    db = FakeDB()
    asyncio.run(db.categories.insert_one({
        "id": "new-category",
        "name": {"el": "Νέα", "en": "New"},
        "blurb": {"el": "", "en": ""},
        "image": "",
    }))
    product = {
        "id": "test-product",
        "name": "Test Product",
        "category": "new-category",
        "price": 10,
        "material": "PLA",
    }
    created = asyncio.run(product_service.create_product(db, product))
    assert created["category"] == "new-category"

    try:
        asyncio.run(product_service.create_product(db, {**product, "id": "other", "category": "not-a-category"}))
    except ValueError as exc:
        assert "invalid category" in str(exc)
    else:
        raise AssertionError("expected invalid category")


def test_category_create_verifies_cloudinary_upload(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setattr(cloudinary_service, "verify_image", lambda public_id, secure_url: ("https://res.cloudinary.com/demo/image/upload/v1/libra3d/categories/verified.png", "libra3d/categories/verified"))

    payload = {
        "name": {"el": "Νέα", "en": "New"},
        "blurb": {"el": "Περιγραφή", "en": "Description"},
        "image": "https://res.cloudinary.com/demo/image/upload/v1/libra3d/categories/verified.png",
        "image_public_id": "libra3d/categories/verified",
    }
    request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
    created = asyncio.run(server.admin_create_category(server.CategoryCreate(**payload), request))
    assert created["image"].endswith("verified.png")
    assert created["image_public_id"] == "libra3d/categories/verified"


def test_category_create_rejects_unverified_upload(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))

    def fail_verify(public_id, secure_url):
        raise ValueError("invalid upload")

    monkeypatch.setattr(cloudinary_service, "verify_image", fail_verify)

    payload = {
        "name": {"el": "Νέα", "en": "New"},
        "blurb": {"el": "Περιγραφή", "en": "Description"},
        "image": "https://example.com/not-cloudinary.png",
        "image_public_id": "libra3d/categories/bad",
    }
    request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
    try:
        asyncio.run(server.admin_create_category(server.CategoryCreate(**payload), request))
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 422
    else:
        raise AssertionError("expected 422")

def test_admin_category_list_update_delete(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))

    # create
    payload = {
        "name": {"el": "Νέα", "en": "New"},
        "blurb": {"el": "Περιγραφή", "en": "Description"},
        "image": "",
    }
    created = asyncio.run(server.admin_create_category(server.CategoryCreate(**payload), make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)))
    assert created["id"] == "new"

    # list
    listed = asyncio.run(server.get_categories())
    assert any(c["id"] == "new" for c in listed)

    # update
    updated = asyncio.run(server.admin_update_category("new", server.CategoryUpdate(name={"el": "Νέα2", "en": "New2"}), make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)))
    assert updated["name"]["en"] == "New2"

    # delete success
    asyncio.run(server.admin_delete_category("new", make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token, method="DELETE")))
    assert asyncio.run(db.categories.find_one({"id": "new"})) is None


def test_category_delete_prevented_when_in_use(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    asyncio.run(db.categories.insert_one({"id": "cat1", "name": {"el": "Κ", "en": "C"}, "blurb": {"el": "", "en": ""}, "image": "", "image_public_id": ""}))
    asyncio.run(db.products.insert_one({"id": "p1", "name": "P", "category": "cat1", "price": 10}))

    try:
        asyncio.run(server.admin_delete_category("cat1", make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token, method="DELETE")))
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 409
    else:
        raise AssertionError("expected 409")

    # service-level
    try:
        asyncio.run(category_service.delete_category(db, "cat1"))
    except ValueError as exc:
        assert "in use" in str(exc)
    else:
        raise AssertionError("expected in use")


def test_category_validation_duplicate_and_invalid_id():
    db = FakeDB()
    # invalid id
    try:
        asyncio.run(category_service.validate_category_id("Bad ID"))
    except ValueError:
        pass
    else:
        raise AssertionError("expected invalid")
    # duplicate create
    asyncio.run(db.categories.insert_one({"id": "dup", "name": {"el": "Α", "en": "A"}, "blurb": {"el": "", "en": ""}, "image": "", "image_public_id": ""}))
    try:
        asyncio.run(category_service.create_category(db, {"id": "dup", "name": {"el": "Β", "en": "B"}, "blurb": {"el": "Π", "en": "D"}, "image": ""}))
    except ValueError as exc:
        assert "already exists" in str(exc)
    else:
        raise AssertionError("expected duplicate")


def test_category_not_found_delete():
    db = FakeDB()
    try:
        asyncio.run(category_service.delete_category(db, "missing"))
    except ValueError as exc:
        assert "not found" in str(exc)
    else:
        raise AssertionError("expected not found")
