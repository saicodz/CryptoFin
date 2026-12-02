import os
import re
from functools import wraps

from flask import Blueprint, jsonify, request, g
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.security import generate_password_hash, check_password_hash

from database import engine


auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")
TOKEN_MAX_AGE = 12 * 60 * 60
TOKEN_SALT = "cryptofin-auth-v1"


def get_serializer():
    secret = os.getenv("AUTH_SECRET_KEY")
    if not secret:
        raise RuntimeError("Authentication secret is not configured.")
    return URLSafeTimedSerializer(secret, salt=TOKEN_SALT)


def create_token(user_id):
    return get_serializer().dumps({"user_id": int(user_id)})


def public_user(user):
    return {
        "user_id": user["user_id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "created_at": str(user["created_at"]) if user["created_at"] else None,
    }


def get_authenticated_user():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    token = header[7:].strip()
    try:
        payload = get_serializer().loads(token, max_age=TOKEN_MAX_AGE)
        user_id = int(payload["user_id"])
    except (BadSignature, SignatureExpired, KeyError, TypeError, ValueError):
        return None
    with engine.connect() as connection:
        user = connection.execute(
            text("""SELECT user_id, full_name, email, is_active, created_at
                   FROM users WHERE user_id = :user_id LIMIT 1"""),
            {"user_id": user_id},
        ).mappings().first()
    if not user or not user["is_active"]:
        return None
    return dict(user)


def require_authentication(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        try:
            user = get_authenticated_user()
        except SQLAlchemyError:
            return jsonify({"application": "CryptoFin", "status": "error", "message": "Authentication service is temporarily unavailable."}), 503
        if user is None:
            return jsonify({"application": "CryptoFin", "status": "error", "message": "Authentication required or session expired."}), 401
        g.current_user = user
        return function(*args, **kwargs)
    return wrapper


@auth_bp.route("/register", methods=["POST"])
def register():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"status": "error", "message": "A valid JSON request is required."}), 400
    full_name = str(payload.get("full_name", "")).strip()
    email = str(payload.get("email", "")).strip().lower()
    password = payload.get("password", "")
    if not 2 <= len(full_name) <= 100:
        return jsonify({"status": "error", "message": "Full name must contain 2 to 100 characters."}), 400
    if len(email) > 150 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"status": "error", "message": "Please provide a valid email address."}), 400
    if not isinstance(password, str) or not 10 <= len(password) <= 128:
        return jsonify({"status": "error", "message": "Password must contain 10 to 128 characters."}), 400
    try:
        with engine.begin() as connection:
            result = connection.execute(
                text("INSERT INTO users (full_name, email, password_hash) VALUES (:full_name, :email, :password_hash)"),
                {"full_name": full_name, "email": email, "password_hash": generate_password_hash(password)},
            )
            user_id = result.lastrowid
            user = connection.execute(
                text("SELECT user_id, full_name, email, is_active, created_at FROM users WHERE user_id = :user_id"),
                {"user_id": user_id},
            ).mappings().first()
        return jsonify({"application": "CryptoFin", "status": "success", "message": "Account created successfully.", "token": create_token(user_id), "user": public_user(dict(user))}), 201
    except IntegrityError:
        return jsonify({"status": "error", "message": "An account with this email already exists."}), 409
    except SQLAlchemyError:
        return jsonify({"status": "error", "message": "Unable to create the account right now."}), 500


@auth_bp.route("/login", methods=["POST"])
def login():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"status": "error", "message": "A valid JSON request is required."}), 400
    email = str(payload.get("email", "")).strip().lower()
    password = payload.get("password", "")
    if not email or not isinstance(password, str) or not password:
        return jsonify({"status": "error", "message": "Email and password are required."}), 400
    try:
        with engine.connect() as connection:
            user = connection.execute(
                text("SELECT user_id, full_name, email, password_hash, is_active, created_at FROM users WHERE email = :email LIMIT 1"),
                {"email": email},
            ).mappings().first()
        if not user or not user["is_active"] or not check_password_hash(user["password_hash"], password):
            return jsonify({"status": "error", "message": "Invalid email or password."}), 401
        user = dict(user)
        return jsonify({"application": "CryptoFin", "status": "success", "message": "Login successful.", "token": create_token(user["user_id"]), "user": public_user(user)}), 200
    except SQLAlchemyError:
        return jsonify({"status": "error", "message": "Unable to complete login right now."}), 500


@auth_bp.route("/me", methods=["GET"])
@require_authentication
def profile():
    return jsonify({"application": "CryptoFin", "status": "success", "user": public_user(g.current_user)}), 200


@auth_bp.route("/logout", methods=["POST"])
@require_authentication
def logout():
    return jsonify({"application": "CryptoFin", "status": "success", "message": "Logout successful. Discard the authentication token."}), 200
