// Run against a dedicated, migrated PostgreSQL instance on loopback.
const testDatabase = process.env.ATLAS_LEARNING_TEST_DB ??
  'postgresql://atlas_learning@127.0.0.1:55439/atlas_learning_local?schema=public';
const database = new URL(testDatabase);
if (
  !['localhost', '127.0.0.1'].includes(database.hostname) ||
  !['/atlas_learning_local', '/aura_security_regression'].includes(database.pathname)
) throw new Error('Usa una base de datos de regresión local.');
const webPort = Number(process.env.ATLAS_LEARNING_TEST_WEB_PORT ?? 3001);
if (!Number.isInteger(webPort) || webPort < 1 || webPort > 65535)
  throw new Error('Puerto del frontend de prueba inválido.');
process.env.DATABASE_URL = testDatabase;
process.env.JWT_SECRET = 'local-learning-regression-session-key';
process.env.FRONTEND_URL = `http://localhost:${webPort}`;
process.env.NODE_ENV = 'test';
process.env.R2_ACCOUNT_ID = 'test';
process.env.R2_ACCESS_KEY_ID = 'test';
process.env.R2_SECRET_ACCESS_KEY = 'test';
process.env.R2_BUCKET_NAME = 'test';

require('reflect-metadata');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { gzipSync } = require('node:zlib');
const PDFDocument = require('pdfkit');
const { hash } = require('bcrypt');
const { Test } = require('@nestjs/testing');
const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { R2Service } = require('../dist/storage/r2.service');
const { configureSecurity } = require('../dist/security/configure');

async function makePdf() {
  const pdf = new PDFDocument();
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  pdf.text('Primer concepto con su explicación.');
  pdf.addPage().text('Segundo concepto en la página siguiente.');
  pdf.end();
  await once(pdf, 'end');
  return Buffer.concat(chunks);
}

async function main() {
  const pdf = await makePdf();
  const objects = new Map();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(R2Service)
    .useValue({
      getFile: async (key) => {
        const bytes = objects.get(key);
        if (!bytes) throw new Error('Fixture no encontrado');
        return {
          Body: Readable.from([bytes]),
          ContentLength: bytes.length,
          ContentType: 'application/pdf',
        };
      },
    })
    .compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureSecurity(app);
  await app.listen(3099, '127.0.0.1');
  const db = app.get(PrismaService);
  const password = randomUUID();
  const userIds = [];
  let universityId;
  let browser;

  async function request(path, { method = 'GET', data, cookie } = {}) {
    const response = await fetch(`http://127.0.0.1:3099${path}`, {
      method,
      headers: {
        Origin: process.env.FRONTEND_URL,
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  }

  try {
    const users = [];
    for (const name of ['Docente', 'Otra cuenta']) {
      const user = await db.user.create({
        data: {
          name,
          email: `${randomUUID()}@example.test`,
          emailVerified: true,
          password: await hash(password, 4),
        },
      });
      users.push(user);
      userIds.push(user.id);
    }
    const [owner, other] = users;
    const [ownerLogin, otherLogin] = await Promise.all(
      users.map((user) =>
        request('/auth/login', {
          method: 'POST',
          data: { email: user.email, password },
        }),
      ),
    );
    assert.equal(ownerLogin.status, 201);
    assert.equal(otherLogin.status, 201);
    const cookie = ownerLogin.cookie;
    const university = await db.university.create({
      data: { name: 'Universidad de prueba', abbreviation: 'DEMO' },
    });
    universityId = university.id;
    const faculty = await db.faculty.create({
      data: { name: 'Facultad', universityId },
    });
    const career = await db.career.create({
      data: { name: 'Carrera', facultyId: faculty.id },
    });
    const subject = await db.subject.create({
      data: { name: 'Materia de prueba', careerId: career.id },
    });
    const hypertext = await db.hypertext.create({
      data: {
        title: subject.name,
        userId: owner.id,
        subjectId: subject.id,
        academicStructureConfirmed: true,
      },
    });
    const unit = await db.unit.create({
      data: { number: 1, title: 'Unidad de prueba', hypertextId: hypertext.id },
    });
    const [topic, legacy] = await Promise.all(
      ['Tema editable', 'Tema anterior al editor'].map((title, index) =>
        db.topic.create({
          data: { number: `1.${index + 1}`, title, unitId: unit.id },
        }),
      ),
    );
    const key = `users/${owner.id}/prueba.pdf`;
    objects.set(key, pdf);
    const material = await db.material.create({
      data: {
        topicId: topic.id,
        type: 'PDF',
        mimeType: 'application/pdf',
        url: key,
        name: 'Documento de prueba',
      },
    });
    await db.material.create({
      data: {
        topicId: legacy.id,
        type: 'LINK',
        url: 'https://example.test/legacy',
        name: 'Enlace original',
      },
    });
    await db.material.create({
      data: {
        topicId: legacy.id,
        type: 'VIDEO',
        url: 'https://www.youtube.com/watch?v=abcdefghijk',
        name: 'Video para el caso',
      },
    });
    const endpoint = `/hypertexts/${hypertext.id}/topics/${topic.id}`;
    const extraction = `${endpoint}/materials/${material.id}/reading`;
    assert.equal(
      (
        await request(extraction, {
          method: 'POST',
          data: {},
          cookie: otherLogin.cookie,
        })
      ).status,
      404,
    );
    const extracted = await request(extraction, {
      method: 'POST',
      data: {},
      cookie,
    });
    assert.equal(extracted.status, 201, JSON.stringify(extracted.body));
    assert.deepEqual(
      extracted.body.pages.map((page) => page.num),
      [1, 2],
    );
    assert.match(extracted.body.pages[0].text, /Primer concepto/);
    assert.match(extracted.body.pages[1].text, /Segundo concepto/);
    const block = {
      id: 'reading-page',
      kind: 'reading',
      title: 'Lectura guardada',
      text: 'Primer concepto. '.repeat(6500),
      glossary: [
        {
          term: 'concepto',
          definition: 'Una idea que organiza lo aprendido.',
          reference: 'Página 1',
        },
      ],
      sourceMaterialId: material.id,
    };
    const save = (data, session = cookie) =>
      request(`${endpoint}/content`, {
        method: 'PATCH',
        data,
        cookie: session,
      });
    assert.equal((await save({ revision: '', blocks: [block] }, null)).status, 401);
    const compressed = await fetch(`http://127.0.0.1:3099${endpoint}/content`, {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        Origin: process.env.FRONTEND_URL,
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
      },
      body: gzipSync(JSON.stringify({ revision: '', blocks: [block] })),
    });
    assert.equal(compressed.status, 415);
    const malformed = await fetch(`http://127.0.0.1:3099${endpoint}/content`, {
      method: 'PATCH',
      headers: { Cookie: cookie, Origin: process.env.FRONTEND_URL, 'Content-Type': 'application/json' },
      body: '{"revision":"", "blocks":',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { message: 'El contenido JSON de la lectura no es válido.' });
    assert.equal(
      (await save({ revision: '', blocks: [block] }, otherLogin.cookie)).status,
      404,
    );
    assert.equal(
      (
        await save({
          revision: '',
          blocks: [
            {
              id: 'bad-link',
              kind: 'resource',
              title: 'Enlace',
              category: 'Artículo',
              url: 'ftp://example.test/resource',
            },
          ],
        })
      ).status,
      400,
    );
    const saved = await save({ revision: '', blocks: [block] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body).slice(0, 500));
    assert.equal(saved.body.blocks[0].sourceMaterialId, material.id);
    assert.equal(saved.body.blocks[0].text, block.text);
    assert.equal((await save({ revision: '', blocks: [block] })).status, 409);
    const reset = await save({ revision: saved.body.revision, blocks: [] });
    assert.equal(reset.status, 200);
    assert.equal(
      (await db.material.findUnique({ where: { id: material.id } })).url,
      key,
    );
    const publication = await request(`/hypertexts/${hypertext.id}/publish`, {
      method: 'POST',
      data: {},
      cookie,
    });
    assert.equal(publication.status, 201, JSON.stringify(publication.body));
    const publicTopic = `/hypertexts/public/${publication.body.slug}/topics/${topic.id}/content`;
    assert.equal((await request(publicTopic)).status, 404);
    console.log(
      'PASS API: extracción por página, autorización, guardado extenso, conflicto de edición, PDF intacto y publicación.',
    );

    if (process.argv.includes('--browser')) {
      const { chromium, webkit, expect } = require(
        require.resolve('@playwright/test', {
          paths: [`${__dirname}/../../web`],
        }),
      );
      browser = process.argv.includes('--webkit')
        ? await webkit.launch({ headless: true })
        : await chromium.launch({ channel: 'msedge', headless: true });
      const context = await browser.newContext();
      const login = await context.request.post(
        `${process.env.FRONTEND_URL}/api/backend/auth/login`,
        {
          headers: { Origin: process.env.FRONTEND_URL },
          data: { email: owner.email, password },
        },
      );
      assert.equal(login.status(), 201);
      const page = await context.newPage();
      await page.goto(
        `${process.env.FRONTEND_URL}/teacher/hypertexts/${hypertext.id}`,
      );
      await page
        .getByRole('button', { name: 'Abrir unidad 1: Unidad de prueba' })
        .click();
      await page
        .getByRole('button', { name: 'Editar contenido del tema' })
        .click();
      await page
        .getByRole('button', { name: 'Convertir en lectura editable' })
        .click();
      const text = page.getByRole('textbox', { name: 'Texto de lectura' });
      await expect(text).toHaveValue(/Primer concepto/);
      await text.fill('Un concepto se puede corregir. ' +
        'Otro concepto. '.repeat(15) + '<em>Nota textual</em>');
      await text.evaluate((element) => element.setSelectionRange(3, 11));
      await page.getByRole('button', { name: 'Definir selección' }).click();
      await page
        .getByRole('textbox', { name: 'Definición', exact: true })
        .fill('Una idea.');
      await page
        .getByRole('textbox', { name: 'Referencia (opcional)' })
        .fill('Página 1');
      await page.getByRole('button', { name: 'Aplicar definición' }).click();
      await page.getByRole('button', { name: 'Editar concepto' }).click();
      await page
        .getByRole('textbox', { name: 'Definición', exact: true })
        .fill('Una idea para aprender.');
      await page.getByRole('button', { name: 'Aplicar definición' }).click();
      await page.getByRole('button', { name: 'Eliminar concepto' }).click();
      await expect(
        page.getByRole('button', { name: 'Editar concepto' }),
      ).toHaveCount(0);
      await text.evaluate((element) => element.setSelectionRange(3, 11));
      await page.getByRole('button', { name: 'Definir selección' }).click();
      await page
        .getByRole('textbox', { name: 'Definición', exact: true })
        .fill('Una idea para aprender.');
      await page
        .getByRole('textbox', { name: 'Referencia (opcional)' })
        .fill('Página 1');
      await page.getByRole('button', { name: 'Aplicar definición' }).click();
      await page.getByRole('button', { name: 'Guardar contenido' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Contenido del tema' }),
      ).toHaveCount(0);

      const guest = await browser.newContext();
      const reader = await guest.newPage();
      const publicUrl = `${process.env.FRONTEND_URL}${publication.body.publicUrl}`;
      const contentPattern = '**/hypertexts/public/*/topics/*/content';
      let releaseContent;
      const delayContent = new Promise((resolve) => {
        releaseContent = resolve;
      });
      await reader.route(contentPattern, async (route) => {
        await delayContent;
        await route.continue();
      });
      await reader.goto(publicUrl);
      await reader
        .getByRole('button', { name: 'Abrir unidad 1: Unidad de prueba' })
        .click();
      const start = reader.getByRole('button', { name: 'Comenzar lectura' });
      await expect(start).toBeDisabled();
      releaseContent();
      await start.click();
      await reader.unroute(contentPattern);
      const terms = reader.getByRole('button', {
        name: 'concepto',
        exact: true,
      });
      await expect(terms).toHaveCount(5);
      await expect(reader.getByText(/<em>Nota textual<\/em>/)).toBeVisible();
      await expect(reader.locator('em', { hasText: 'Nota textual' })).toHaveCount(0);
      const term = terms.first();
      await term.hover();
      await expect(reader.getByRole('tooltip')).toHaveText(
        /Una idea para aprender.*Página 1/,
      );
      await reader.mouse.move(1, 1);
      await reader.getByRole('button', { name: 'Ampliar recurso' }).focus();
      await reader.keyboard.press('Tab');
      await expect(term).toBeFocused();
      await expect(reader.getByRole('tooltip')).toBeVisible();
      await reader.keyboard.press('Escape');
      await expect(reader.getByRole('tooltip')).toHaveCount(0);
      await reader.getByRole('button', { name: 'Contenido siguiente' }).click();
      await expect(
        reader.getByText(/Segundo concepto en la página/),
      ).toBeVisible();
      const link = reader.url();
      await reader.reload();
      await expect(
        reader.getByText(/Segundo concepto en la página/),
      ).toBeVisible();
      await reader.getByRole('button', { name: 'Ver PDF original' }).click();
      const originalViewer = reader.getByRole('region', { name: 'Visor del recurso' });
      await expect(originalViewer.getByText('Documento de prueba', { exact: true }).first())
        .toBeVisible();
      await expect(originalViewer.getByRole('button', { name: 'Página siguiente' }))
        .toBeEnabled();
      await expect(originalViewer.locator('canvas')).toBeVisible();
      await originalViewer.getByRole('button', { name: 'Página siguiente' }).click();
      await expect(originalViewer.getByRole('spinbutton', { name: 'Número de página' }))
        .toHaveValue('2');

      const mobile = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const mobileReader = await mobile.newPage();
      await mobileReader.goto(link);
      await mobileReader
        .getByRole('button', { name: 'Contenido anterior' })
        .tap();
      await mobileReader
        .getByRole('button', { name: 'concepto', exact: true })
        .first()
        .tap();
      await expect(mobileReader.getByRole('tooltip')).toBeVisible();
      console.log(
        'PASS navegador: conversión, corrección, glosario con ratón, teclado y móvil, navegación y PDF original.',
      );

      await page
        .getByRole('button', { name: 'Editar contenido del tema' })
        .click();
      await page
        .getByRole('button', { name: 'Añadir selección múltiple' })
        .click();
      await page
        .getByRole('textbox', { name: 'Enunciado' })
        .fill('¿Qué conceptos pertenecen a la lectura?');
      const quizOption = (index) =>
        page.getByRole('group', { name: `Opción ${index}` });
      await quizOption(1).getByRole('textbox').fill('Primer concepto');
      await quizOption(2).getByRole('textbox').fill('Segundo concepto');
      await quizOption(2).getByRole('checkbox').check();
      await page.getByRole('button', { name: 'Añadir opción' }).click();
      await quizOption(3).getByRole('textbox').fill('Un concepto ajeno');
      await page
        .getByRole('textbox', { name: 'Retroalimentación' })
        .fill('Ambos conceptos aparecen en las lecturas.');
      await page.getByRole('button', { name: 'Subir bloque' }).click();

      await page
        .getByRole('button', { name: 'Añadir relación de columnas' })
        .click();
      await page
        .getByRole('textbox', { name: 'Enunciado' })
        .fill('Relaciona cada concepto con su página.');
      await page
        .getByRole('textbox', { name: 'Columna izquierda' })
        .nth(0)
        .fill('Primer concepto');
      await page
        .getByRole('textbox', { name: 'Columna derecha' })
        .nth(0)
        .fill('Página uno');
      await page
        .getByRole('textbox', { name: 'Columna izquierda' })
        .nth(1)
        .fill('Segundo concepto');
      await page
        .getByRole('textbox', { name: 'Columna derecha' })
        .nth(1)
        .fill('Página dos');
      await page
        .getByRole('textbox', { name: 'Retroalimentación' })
        .fill('Revisa el orden en el documento.');

      await page.getByRole('button', { name: 'Añadir caso' }).click();
      await page
        .getByRole('textbox', { name: 'Descripción del caso' })
        .fill('Un caso que combina los dos conceptos.');
      await page
        .getByRole('textbox', { name: 'URL de imagen (opcional)' })
        .fill('https://example.test/caso.png');
      await page
        .getByRole('textbox', { name: 'Texto alternativo de la imagen' })
        .fill('Diagrama del caso');
      await page.getByRole('checkbox', { name: 'Video para el caso' }).check();
      await page
        .getByRole('button', { name: 'Añadir sección desplegable' })
        .click();
      await page
        .getByRole('textbox', { name: 'Título de la sección' })
        .fill('Información adicional');
      await page
        .getByRole('textbox', { name: 'Información de la sección' })
        .fill('Datos que se revelan al abrir.');
      await page.getByRole('button', { name: 'Añadir referencia' }).click();
      await page
        .getByRole('textbox', { name: 'Referencia 1' })
        .fill('Referencia bibliográfica del caso.');
      await page
        .getByRole('button', { name: 'Añadir pregunta al caso' })
        .click();
      await page
        .getByRole('textbox', { name: 'Enunciado' })
        .fill('¿El caso combina los dos conceptos?');
      await quizOption(1).getByRole('textbox').fill('Sí');
      await quizOption(2).getByRole('textbox').fill('No');
      await page
        .getByRole('textbox', { name: 'Retroalimentación' })
        .fill('El caso conecta ambas páginas.');

      await page
        .getByRole('button', { name: 'Añadir recurso complementario' })
        .click();
      await page
        .getByRole('textbox', { name: 'Título del bloque' })
        .fill('Libro de consulta');
      await page
        .getByRole('combobox', { name: 'Categoría' })
        .selectOption('Libro');
      await page
        .getByRole('textbox', { name: 'Descripción (opcional)' })
        .fill('Material para ampliar el tema.');
      await page
        .getByRole('textbox', { name: 'URL del recurso' })
        .fill('https://example.test/libro');
      await page
        .getByRole('textbox', { name: 'Referencia (opcional)' })
        .fill('Edición de prueba.');
      await page.getByRole('button', { name: 'Guardar contenido' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Contenido del tema' }),
      ).toHaveCount(0);

      await reader.route('https://example.test/caso.png', (route) =>
        route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a63sAAAAASUVORK5CYII=',
            'base64',
          ),
        }),
      );
      await reader.route('https://www.youtube.com/embed/*', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<p>Video simulado</p>',
        }),
      );
      await reader.goto(publicUrl);
      await reader
        .getByRole('button', { name: 'Abrir unidad 1: Unidad de prueba' })
        .click();
      await reader.getByRole('button', { name: 'Comenzar lectura' }).click();
      await reader.getByRole('button', { name: 'Contenido siguiente' }).click();
      await reader.getByRole('checkbox', { name: 'Primer concepto' }).check();
      await reader.getByRole('button', { name: 'Comprobar respuesta' }).click();
      await expect(reader.getByRole('status')).toHaveText(
        /Revisa tu respuesta/,
      );
      await reader.getByRole('button', { name: 'Volver a intentar' }).click();
      await reader.getByRole('checkbox', { name: 'Primer concepto' }).check();
      await reader.getByRole('checkbox', { name: 'Segundo concepto' }).check();
      await reader.getByRole('button', { name: 'Comprobar respuesta' }).click();
      await expect(reader.getByRole('status')).toHaveText(/Respuesta correcta/);
      await reader
        .getByRole('button', { name: 'Relación de columnas' })
        .click();
      await reader
        .getByRole('combobox', { name: 'Primer concepto' })
        .selectOption('Página uno');
      await reader
        .getByRole('combobox', { name: 'Segundo concepto' })
        .selectOption('Página dos');
      await reader
        .getByRole('button', { name: 'Comprobar relaciones' })
        .click();
      await expect(reader.getByRole('status')).toHaveText(/Respuesta correcta/);
      await reader.getByRole('button', { name: 'Caso educativo' }).click();
      await expect(
        reader.getByRole('img', { name: 'Diagrama del caso' }),
      ).toBeVisible();
      await expect(reader.locator('iframe')).toHaveCount(0);
      await reader.getByText('Información adicional', { exact: true }).click();
      await expect(
        reader.getByText('Datos que se revelan al abrir.'),
      ).toBeVisible();
      await reader.getByText('Video para el caso', { exact: true }).click();
      await expect(
        reader.locator('iframe[title="Video para el caso"]'),
      ).toHaveCount(1);
      await reader.getByRole('radio', { name: 'Sí' }).check();
      await reader.getByRole('button', { name: 'Comprobar respuesta' }).click();
      await expect(reader.getByRole('status')).toHaveText(/Respuesta correcta/);
      await expect(
        reader.getByText('Referencia bibliográfica del caso.'),
      ).toBeVisible();
      await expect(
        reader
          .getByRole('region', { name: 'Recursos complementarios' })
          .getByRole('link', { name: 'Libro de consulta' }),
      ).toHaveAttribute('href', 'https://example.test/libro');

      const originalReading = (await request(publicTopic)).body.blocks.find(
        (item) => item.sourceMaterialId === material.id,
      );
      const destination = `/hypertexts/${hypertext.id}/topics/${legacy.id}/content`;
      const legacyCase = {
        id: 'case-in-destination',
        kind: 'case',
        title: 'Caso del tema de destino',
        description: 'Caso educativo existente.',
        sections: [],
        mediaIds: [],
        references: [],
        activities: [{
          id: originalReading.id,
          kind: 'quiz',
          title: 'Actividad previa',
          prompt: '¿Qué tema se abrió?',
          feedback: 'Revisa el índice.',
          choices: [{ label: 'Tema anterior', correct: true }, { label: 'Otro tema', correct: false }],
        }],
      };
      assert.equal((await request(destination, {
        method: 'PATCH', data: { revision: '', blocks: [legacyCase] }, cookie,
      })).status, 200);
      const move = await request(`/materials/${material.id}/topic`, {
        method: 'PATCH',
        data: { topicNumber: legacy.number },
        cookie,
      });
      assert.equal(move.status, 200, JSON.stringify(move.body));
      const movedReading = await request(
        `/hypertexts/public/${publication.body.slug}/topics/${legacy.id}/content`,
      );
      assert.equal(movedReading.status, 200);
      const movedBlocks = movedReading.body.blocks.filter((item) => item.kind === 'reading');
      assert.equal(movedBlocks.length, 2);
      assert(movedBlocks.every((item) => item.sourceMaterialId === material.id));
      assert(movedBlocks.every((item) => item.id !== originalReading.id));
      const movedRevision = (await request(destination, { cookie })).body.revision;
      assert.equal((await request(destination, {
        method: 'PATCH', data: { revision: movedRevision, blocks: movedReading.body.blocks }, cookie,
      })).status, 200);
      const withoutPdf = await request(publicTopic);
      assert.equal(withoutPdf.status, 200);
      assert(withoutPdf.body.blocks.some((item) => item.kind === 'case'));
      const publicTree = await request(
        `/hypertexts/public/${publication.body.slug}`,
      );
      assert(
        publicTree.body.units[0].topics.some(
          (item) => item.id === topic.id && item.materials.length === 0,
        ),
      );
      console.log(
        'PASS navegador y API: actividades, retroalimentación, caso, medios diferidos, enlaces y reasignación de la lectura.',
      );
    }
  } finally {
    await browser?.close();
    if (universityId)
      await db.university.delete({ where: { id: universityId } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
