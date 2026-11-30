import asyncio
from unittest.mock import patch, MagicMock

import auth
import server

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
    from starlette.requests import Request
    return Request({"type": "http", "method": "POST", "path": "/", "headers": headers, "client": ("127.0.0.1", 1234)})


async def create_user(db, email, password, role):
    return await auth.create_user(db, email, password, role)


def test_translation_requires_admin(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    support = asyncio.run(create_user(db, "support@example.com", "password123456", "support"))
    support_token, csrf_token = asyncio.run(auth.create_session(db, support["_id"]))
    monkeypatch.setenv("AZURE_TRANSLATOR_KEY", "test-key")

    async def run():
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: support_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        from fastapi import HTTPException
        try:
            await server.admin_suggest_translation(server.TranslationSuggestRequest(text="Γεια"), request)
        except HTTPException as exc:
            assert exc.status_code == 403
        else:
            raise AssertionError("expected 403")

    asyncio.run(run())


def test_translation_missing_config(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.delenv("AZURE_TRANSLATOR_KEY", raising=False)

    async def run():
        request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
        from fastapi import HTTPException
        try:
            await server.admin_suggest_translation(server.TranslationSuggestRequest(text="Γεια"), request)
        except HTTPException as exc:
            assert exc.status_code == 503
        else:
            raise AssertionError("expected 503")

    asyncio.run(run())


def test_translation_success(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setenv("AZURE_TRANSLATOR_KEY", "test-key")
    monkeypatch.setenv("AZURE_TRANSLATOR_REGION", "northeurope")
    monkeypatch.setenv("AZURE_TRANSLATOR_ENDPOINT", "https://api.cognitive.microsofttranslator.com/")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = [{"translations": [{"text": "Hello"}]}]
    mock_response.raise_for_status = MagicMock()

    with patch("server.requests.post", return_value=mock_response) as mocked:
        async def run():
            request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
            result = await server.admin_suggest_translation(server.TranslationSuggestRequest(text="Γεια"), request)
            assert result == {"text": "Hello"}
        asyncio.run(run())
        assert mocked.called
        kwargs = mocked.call_args.kwargs
        assert "Ocp-Apim-Subscription-Key" in kwargs["headers"]
        assert kwargs["headers"]["Ocp-Apim-Subscription-Key"] == "test-key"
        assert kwargs["json"] == [{"Text": "Γεια"}]


def test_translation_provider_failure(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setenv("AZURE_TRANSLATOR_KEY", "test-key")

    with patch("server.requests.post", side_effect=server.requests.RequestException("boom")):
        async def run():
            request = make_request(cookies={auth.SESSION_COOKIE_NAME: admin_token, auth.CSRF_COOKIE_NAME: csrf_token}, csrf=csrf_token)
            from fastapi import HTTPException
            try:
                await server.admin_suggest_translation(server.TranslationSuggestRequest(text="Γεια"), request)
            except HTTPException as exc:
                assert exc.status_code == 502
            else:
                raise AssertionError("expected 502")
        asyncio.run(run())


def test_translation_validation(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(server, "db", db)
    admin = asyncio.run(create_user(db, "admin@example.com", "password123456", "admin"))
    admin_token, csrf_token = asyncio.run(auth.create_session(db, admin["_id"]))
    monkeypatch.setenv("AZURE_TRANSLATOR_KEY", "test-key")

    from pydantic import ValidationError
    try:
        server.TranslationSuggestRequest(text="")
    except ValidationError:
        pass
    else:
        raise AssertionError("expected validation error")

    try:
        server.TranslationSuggestRequest(text="x" * 201)
    except ValidationError:
        pass
    else:
        raise AssertionError("expected validation error")
