import asyncio
import io

from starlette.requests import Request
from starlette.datastructures import Headers

import auth
import server
import cloudinary_service


class FakeCollection:
    def __init__(self):
        self.docs = []

    async def find_one(self, query=None, projection=None):
        query = query or {}
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        import uuid
        new_doc = dict(doc)
        if "_id" not in new_doc:
            new_doc["_id"] = str(uuid.uuid4())
        self.docs.append(new_doc)
        return type("Result", (), {"inserted_id": new_doc["_id"]})()

    async def count_documents(self, query=None):
        return len(self.docs)


class FakeDB:
    def __init__(self):
        self.users = FakeCollection()
        self.sessions = FakeCollection()
        self.categories = FakeCollection()


def make_request(cookies=None, csrf=None):
    headers = []
    if cookies:
        headers.append((b"cookie", "; ".join(f"{k}={v}" for k, v in cookies.items()).encode()))
    if csrf:
        headers.append((b"x-csrf-token", csrf.encode()))
    return Request({"type": "http", "method": "POST", "path": "/", "headers": headers, "client": ("127.0.0.1", 1234)})


async def create_user(db, email, password, role):
    return await auth.create_user(db, email, password, role)


def test_upload_requires_admin(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    support = asyncio.run(create_user(db, "support@example.com", "password123456", "support"))
    support_token, csrf_token = asyncio.run(auth.create_session(db, support["_id"]))
    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: True)

    async def run():
        from fastapi import UploadFile
        upload = UploadFile(filename="test.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"\x00" * 10), headers=Headers({"content-type": "image/png"}))
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: support_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_upload_category_image(request, upload)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 403
        else:
            raise AssertionError("expected 403")

    asyncio.run(run())


def test_upload_rejects_unconfigured_provider(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: False)

    async def run():
        from fastapi import UploadFile
        upload = UploadFile(filename="test.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"\x00" * 10), headers=Headers({"content-type": "image/png"}))
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_upload_category_image(request, upload)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 503
        else:
            raise AssertionError("expected 503")

    asyncio.run(run())


def test_upload_signature_route_registered():
    route_methods = {
        (tuple(sorted(route.methods)), route.path)
        for route in server.app.routes
        if getattr(route, "methods", None)
    }
    assert (("POST",), "/api/admin/categories/upload-signature") in route_methods


def test_upload_signature_requires_admin(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    support = asyncio.run(create_user(db, "support@example.com", "password123456", "support"))
    support_token, csrf_token = asyncio.run(auth.create_session(db, support["_id"]))
    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: True)
    monkeypatch.setattr(cloudinary_service, "create_upload_signature", lambda: {
        "cloud_name": "demo",
        "api_key": "key",
        "timestamp": "123",
        "signature": "sig",
        "folder": "libra3d/categories",
        "public_id": "libra3d/categories/abc",
        "upload_url": "https://api.cloudinary.com/v1_1/demo/image/upload",
        "max_bytes": 5 * 1024 * 1024,
    })

    async def run_support():
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: support_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_create_category_upload_signature(request)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 403
        else:
            raise AssertionError("expected 403")

    asyncio.run(run_support())

    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, admin_csrf = asyncio.run(auth.create_session(db, admin["_id"]))

    async def run_admin():
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: admin_csrf}, csrf=admin_csrf)
        result = await server.admin_create_category_upload_signature(request)
        assert result["folder"] == "libra3d/categories"
        assert result["public_id"].startswith("libra3d/categories/")
        assert "api_secret" not in result
        assert result["max_bytes"] == 5 * 1024 * 1024

    asyncio.run(run_admin())


def test_upload_signature_unconfigured(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: False)

    async def run():
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_create_category_upload_signature(request)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 503
        else:
            raise AssertionError("expected 503")

    asyncio.run(run())


def test_upload_success_and_validation(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: True)
    monkeypatch.setattr(cloudinary_service, "upload_image", lambda data, content_type: ("https://res.cloudinary.com/demo/image/upload/v1/libra3d/categories/abc.png", "libra3d/categories/abc"))

    async def run_success():
        from fastapi import UploadFile
        upload = UploadFile(filename="test.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"\x00" * 10), headers=Headers({"content-type": "image/png"}))
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        result = await server.admin_upload_category_image(request, upload)
        assert result["url"].startswith("https://res.cloudinary.com/")
        assert result["public_id"] == "libra3d/categories/abc"

    asyncio.run(run_success())

    # invalid content type
    async def run_invalid():
        from fastapi import UploadFile
        upload = UploadFile(filename="test.txt", file=io.BytesIO(b"not an image"), headers=Headers({"content-type": "text/plain"}))
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_upload_category_image(request, upload)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 422
        else:
            raise AssertionError("expected 422")

    asyncio.run(run_invalid())

    # provider failure
    def fail_upload(data, content_type):
        raise RuntimeError("boom")

    monkeypatch.setattr(cloudinary_service, "upload_image", fail_upload)

    async def run_failure():
        from fastapi import UploadFile
        upload = UploadFile(filename="test.png", file=io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"\x00" * 10), headers=Headers({"content-type": "image/png"}))
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        try:
            await server.admin_upload_category_image(request, upload)
        except Exception as exc:
            assert getattr(exc, "status_code", None) == 502
        else:
            raise AssertionError("expected 502")

    asyncio.run(run_failure())