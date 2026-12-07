import { registerUser, loginUser, refreshSession, logoutSession } from './auth.service.js';
import { validateRegister, validateLogin } from './auth.validator.js';
import { googleLogin, completeGoogleSignup } from './google.service.js';
import { requestPasswordReset, resetPassword, changePassword } from './password.service.js';

const COOKIE_NAME = 'refreshToken';
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  // Фронт (Vercel) і бекенд (Render) на різних доменах: у продакшені cookie має бути SameSite=None
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

export async function register(req, res, next) {
  try {
    const validation = validateRegister(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors[0],
          details: validation.errors,
        },
      });
    }

    const { user, accessToken, refreshToken } = await registerUser(req.body);

    res.cookie(COOKIE_NAME, refreshToken, COOKIE_OPTIONS);
    return res.status(201).json({
      user,
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const validation = validateLogin(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors[0],
          details: validation.errors,
        },
      });
    }

    const userAgent = req.headers['user-agent'];
    const ip = req.ip || req.connection.remoteAddress;

    const { user, accessToken, refreshToken } = await loginUser({
      login: req.body.login,
      password: req.body.password,
      restore: req.body.restore === true,
      userAgent,
      ip,
    });

    res.cookie(COOKIE_NAME, refreshToken, COOKIE_OPTIONS);
    return res.json({
      user,
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req, res, next) {
  try {
    const refreshToken = req.cookies[COOKIE_NAME] || req.body.refreshToken;
    const userAgent = req.headers['user-agent'];
    const ip = req.ip || req.connection.remoteAddress;

    const {
      user,
      accessToken,
      refreshToken: newRefreshToken,
    } = await refreshSession({
      refreshToken,
      userAgent,
      ip,
    });

    res.cookie(COOKIE_NAME, newRefreshToken, COOKIE_OPTIONS);
    return res.json({
      user,
      accessToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const refreshToken = req.cookies[COOKIE_NAME] || req.body.refreshToken;
    if (refreshToken) {
      await logoutSession({ refreshToken });
    }
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
    return res.json({ ok: true, message: 'Успішний вихід' });
  } catch (err) {
    next(err);
  }
}

// Відповідь після успішного входу: refresh-токен у httpOnly cookie, access-токен у JSON
function sendSession(res, { user, accessToken, refreshToken }) {
  res.cookie(COOKIE_NAME, refreshToken, COOKIE_OPTIONS);
  return res.json({ user, accessToken });
}

function requestMeta(req) {
  return { userAgent: req.headers['user-agent'], ip: req.ip };
}

// POST /api/auth/google { credential }
export async function google(req, res, next) {
  try {
    const result = await googleLogin(req.body.credential, requestMeta(req), {
      restore: req.body.restore === true,
    });
    // Новий користувач: фронт має показати поле вибору username
    if (result.needsUsername) return res.json(result);
    return sendSession(res, result);
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/google/complete { signupToken, username }
export async function googleComplete(req, res, next) {
  try {
    const result = await completeGoogleSignup(req.body, requestMeta(req));
    res.status(201);
    return sendSession(res, result);
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/forgot-password { email }
export async function forgotPassword(req, res, next) {
  try {
    await requestPasswordReset(req.body.email);
    res.json({
      ok: true,
      message: 'Якщо такий email зареєстровано, ми надіслали лист із посиланням',
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/reset-password { token, password }
export async function resetPasswordHandler(req, res, next) {
  try {
    await resetPassword(req.body.token, req.body.password);
    res.json({ ok: true, message: 'Пароль змінено. Увійдіть з новим паролем' });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/change-password { current_password, new_password }
export async function changePasswordHandler(req, res, next) {
  try {
    await changePassword(req.user, req.cookies[COOKIE_NAME], req.body);
    res.json({ ok: true, message: 'Пароль змінено. Інші сесії завершено' });
  } catch (err) {
    next(err);
  }
}
