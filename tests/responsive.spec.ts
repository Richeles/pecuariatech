import { expect, test, type Browser } from "@playwright/test";

const viewports = [
  { name: "iPhone compacto", width: 360, height: 800, mobile: true },
  { name: "Android moderno", width: 393, height: 873, mobile: true },
  { name: "tablet retrato", width: 768, height: 1024, mobile: false },
  { name: "tablet paisagem", width: 1024, height: 768, mobile: false },
  { name: "notebook", width: 1366, height: 768, mobile: false },
  { name: "desktop amplo", width: 1920, height: 1080, mobile: false },
] as const;

async function createViewportPage(
  browser: Browser,
  viewport: (typeof viewports)[number],
) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    deviceScaleFactor: viewport.mobile ? 2 : 1,
  });

  return {
    context,
    page: await context.newPage(),
  };
}

async function expectDeviceViewportMeta(
  page: import("@playwright/test").Page,
) {
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(viewport ?? "").toContain("width=device-width");
}

async function expectNoHorizontalOverflow(
  page: import("@playwright/test").Page,
) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));

  expect(
    dimensions.document,
    `Documento ultrapassou a largura do viewport: ${JSON.stringify(dimensions)}`,
  ).toBeLessThanOrEqual(dimensions.viewport + 1);

  expect(
    dimensions.body,
    `Body ultrapassou a largura do viewport: ${JSON.stringify(dimensions)}`,
  ).toBeLessThanOrEqual(dimensions.viewport + 1);
}

for (const viewport of viewports) {
  test(`planos públicos responsivos — ${viewport.name}`, async ({ browser }) => {
    const { context, page } = await createViewportPage(browser, viewport);

    try {
      await page.goto("/pt/planos", { waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("heading", { name: /Planos PecuariaTech/i }),
      ).toBeVisible();

      for (const plan of ["Básico", "Profissional", "Ultra", "Empresarial", "Dominus 360°"]) {
        await expect(page.getByText(plan, { exact: true }).first()).toBeVisible();
      }

      await expectDeviceViewportMeta(page);
      await expectNoHorizontalOverflow(page);
    } finally {
      await context.close();
    }
  });
}

test("jornadas autenticadas do dashboard responsivas — Admin Master", async ({ browser }) => {
  const storageState = process.env.PLAYWRIGHT_AUTH_STATE;
  test.skip(
    !storageState,
    "Defina PLAYWRIGHT_AUTH_STATE com storageState local de uma conta Admin Master de teste.",
  );

  const routes = [
    "/pt/dashboard",
    "/pt/dashboard/rebanho",
    "/pt/dashboard/pastagem",
    "/pt/dashboard/financeiro",
    "/pt/dashboard/financeiro/contas",
    "/pt/dashboard/engorda",
    "/pt/dashboard/engorda/nutricao",
    "/pt/dashboard/cfo",
    "/pt/dashboard/nura",
    "/pt/dashboard/planilha-operacional",
    "/pt/dashboard/linha-do-tempo",
    "/pt/dashboard/admin",
    "/pt/dashboard/admin/rtv",
    "/pt/dashboard/assinatura/plano",
  ];

  for (const viewport of viewports) {
    const context = await browser.newContext({
      storageState,
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
      deviceScaleFactor: viewport.mobile ? 2 : 1,
    });

    try {
      for (const route of routes) {
        const page = await context.newPage();
        const pageErrors: string[] = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));

        const response = await page.goto(route, {
          waitUntil: "domcontentloaded",
        });

        expect(
          response?.status() ?? 500,
          `${route} falhou em ${viewport.name}`,
        ).toBeLessThan(400);

        await expect(page.locator("body")).toBeVisible();
        await expectDeviceViewportMeta(page);
        await expectNoHorizontalOverflow(page);
        expect(
          pageErrors,
          `Exceções JavaScript em ${route} / ${viewport.name}`,
        ).toEqual([]);

        await page.close();
      }
    } finally {
      await context.close();
    }
  }
});
