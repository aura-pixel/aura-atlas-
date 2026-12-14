process.env.DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5433/aura_security_regression?schema=public';
process.env.JWT_SECRET =
  'isolated-email-grace-test-secret-at-least-32-characters';
process.env.FRONTEND_URL = 'http://localhost:3001';
process.env.NODE_ENV = 'test';
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { configureSecurity } = require('../dist/security/configure');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { EmailService } = require('../dist/auth/email.service');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
(async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  configureSecurity(app);
  const db = app.get(PrismaService);
  const mail = [];
  app.get(EmailService).sendVerification = async (email, token) => {
    mail.push({ email, token });
    throw new Error('SMTP unavailable in this fixture');
  };
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const email = `grace-${randomUUID()}@audit.invalid`,
    password = 'Local-only-password-123!';
  async function req(path, data, cookie) {
    const res = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        Origin: process.env.FRONTEND_URL,
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const body = await res.json();
    return { res, body };
  }
  try {
    let r = await req('/auth/register', {
      name: 'Grace test',
      email,
      password,
    });
    assert.equal(r.res.status, 201);
    assert.equal(r.body.verificationRequired, false);
    const registration = r.body;
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    assert.equal(user.emailVerified, false);
    assert.equal(mail[0].email, email);
    console.log('PASS registration leaves email unverified and issues a verification link');
    r = await req('/auth/login', { email, password });
    assert.equal(r.res.status, 201);
    const cookie = r.res.headers.get('set-cookie').split(';')[0];
    assert.equal((await req('/auth/me', null, cookie)).res.status, 200);
    assert.equal((await req('/users/me', null, cookie)).res.status, 200);
    console.log('PASS unverified login, session and profile');
    const otherPassword = 'Other-local-password-456!';
    const duplicate = await req('/auth/register', {
      name: 'Grace test', email: email.toUpperCase(), password: otherPassword,
    });
    assert.equal(duplicate.res.status, 201);
    assert.deepEqual(duplicate.body, registration);
    const wrongLogin = await req('/auth/login', { email, password: otherPassword });
    assert.equal(wrongLogin.res.status, 401);
    assert.equal(wrongLogin.res.headers.has('set-cookie'), false);
    console.log('PASS duplicate registration stays generic and preserves the password');
    await db.user.update({
      where: { email },
      data: {
        createdAt: new Date(Date.now() - 30 * 86400000),
        emailVerificationDeadline: new Date(0),
      },
    });
    const afterDeadline = await req('/auth/login', { email, password });
    assert.equal(afterDeadline.res.status, 201);
    assert.equal(afterDeadline.body.user.emailVerified, false);
    assert.equal((await db.user.findUniqueOrThrow({ where: { email } })).emailVerified, false);
    const existingSession = await req('/auth/me', null, cookie);
    assert.equal(existingSession.res.status, 200);
    assert.equal(existingSession.body.emailVerified, false);
    assert.equal((await req('/users/me', null, cookie)).res.status, 200);
    console.log('PASS former deadline does not affect new or existing sessions');
    r = await req('/auth/verify-email', { token: mail[0].token });
    assert.equal(r.res.status, 201);
    assert.equal(
      (await req('/auth/verify-email', { token: mail[0].token })).res.status,
      401,
    );
    assert.equal(
      (await req('/auth/login', { email, password })).res.status,
      201,
    );
    const verified = await req('/auth/me', null, cookie);
    assert.equal(verified.res.status, 200);
    assert.equal(verified.body.emailVerified, true);
    console.log('PASS verification still works and token replay is rejected');
    const logout = await req('/auth/logout', {}, cookie);
    assert.equal(logout.res.status, 201);
    assert.equal((await req('/auth/me', null, cookie)).res.status, 401);
    const otherCookie = afterDeadline.res.headers.get('set-cookie').split(';')[0];
    await db.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await req('/auth/me', null, otherCookie)).res.status, 401);
    console.log('PASS logout still revokes sessions and expired sessions remain blocked');
    const bad = await req('/auth/register', {
      name: 'Forged',
      email: `forged-${email}`,
      password,
      emailVerificationDeadline: '2099-01-01',
    });
    assert.equal(bad.res.status, 400);
    console.log('PASS client cannot supply its deadline');
  } finally {
    await db.user.deleteMany({ where: { email } });
    await app.close();
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
