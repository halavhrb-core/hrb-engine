import {
  HRB_PUBLIC_FAQS,
  HRB_PUBLIC_HOME,
  HRB_PUBLIC_SERVICES,
} from "../../shared/publicHomepageSeo";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function jsonLd(value: object): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

const publicOrganization = {
  "@type": "Organization",
  "@id": HRB_PUBLIC_HOME.url + "#organization",
  name: "HRB",
  alternateName: "hRB",
  url: HRB_PUBLIC_HOME.url,
  description: HRB_PUBLIC_HOME.description,
};

const publicSoftware = {
  "@type": "SoftwareApplication",
  "@id": HRB_PUBLIC_HOME.url + "#software",
  name: "HRB",
  url: HRB_PUBLIC_HOME.url,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description: HRB_PUBLIC_HOME.description,
  publisher: { "@id": HRB_PUBLIC_HOME.url + "#organization" },
};

const publicFaq = {
  "@type": "FAQPage",
  "@id": HRB_PUBLIC_HOME.url + "#faq",
  mainEntity: HRB_PUBLIC_FAQS.map(item => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
};

function homepageMeta(): string {
  const title = escapeHtml(HRB_PUBLIC_HOME.title);
  const description = escapeHtml(HRB_PUBLIC_HOME.description);
  const home = escapeHtml(HRB_PUBLIC_HOME.url);
  return [
    '<meta name="description" content="' + description + '" />',
    '<link rel="canonical" href="' + home + '" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="ar_SA" />',
    '<meta property="og:site_name" content="HRB" />',
    '<meta property="og:title" content="' + title + '" />',
    '<meta property="og:description" content="' + description + '" />',
    '<meta property="og:url" content="' + home + '" />',
    '<meta property="og:image" content="https://hrb.it.com/hrb-social.png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="HRB منصة إدارة المخزون والمبيعات والمشتريات والفروع" />',
    '<meta name="twitter:image" content="https://hrb.it.com/hrb-social.png" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<script type="application/ld+json">' +
      jsonLd({ "@context": "https://schema.org", "@graph": [publicOrganization, publicSoftware, publicFaq] }) +
      '</script>',
  ].join("\n    ");
}

function homepageFallback(): string {
  const services = HRB_PUBLIC_SERVICES.map(item => {
    const link = "/login?mode=signup&next=" + encodeURIComponent(item.workspacePath);
    return "<article><h3>" + escapeHtml(item.title) + "</h3><p>" +
      escapeHtml(item.description) + '</p><a href="' + escapeHtml(link) +
      '">استكشف الخدمة بعد التسجيل</a></article>';
  }).join("\n");
  const faqs = HRB_PUBLIC_FAQS.map(item =>
    "<article><h3>" + escapeHtml(item.question) + "</h3><p>" +
    escapeHtml(item.answer) + "</p></article>"
  ).join("\n");

  // Genuine first-response content, visible without JavaScript. React replaces this
  // with the matching interactive landing page after boot, not a crawler-only copy.
  return [
    '<div data-hrb-public-first-response="true" dir="rtl" lang="ar" style="font-family:system-ui,sans-serif;margin:auto;max-width:1080px;padding:24px;line-height:1.9;color:#172b4d">',
    '<header><a href="/" style="font-weight:800">HRB</a> — منصة لإدارة الأعمال <a href="/login">تسجيل الدخول</a></header>',
    "<main>",
    "<section><h1>" + escapeHtml(HRB_PUBLIC_HOME.heading) + "</h1>",
    "<p>نخفّف عبء الإدارة. ونضاعف قيمة العمل.</p>",
    "<p>" + escapeHtml(HRB_PUBLIC_HOME.introduction) + "</p>",
    '<p><a href="/login?mode=signup">ابدأ مع HRB</a></p></section>',
    "<section><h2>خدمات إدارة الأعمال في HRB</h2>" + services + "</section>",
    "<section><h2>أسئلة شائعة عن HRB</h2>" + faqs + "</section>",
    "</main></div>",
  ].join("\n");
}

const sensitiveRootParameters = ["retailClosure", "access_token", "auth", "auth_error", "code", "state"];

export function renderPublicHomepageHtml(template: string, requestUrl: string): string {
  const url = new URL(requestUrl, HRB_PUBLIC_HOME.url);
  if (url.pathname !== "/" || sensitiveRootParameters.some(parameter => url.searchParams.has(parameter))) {
    return template;
  }

  // Only public / receives crawlable HTML, a self-referencing canonical
  // and an honest JSON-LD graph. Other app routes retain their existing HTML.
  return template
    .replace(/<title>[\s\S]*?<\/title>/i, "<title>" + escapeHtml(HRB_PUBLIC_HOME.title) + "</title>")
    .replace("</head>", "    " + homepageMeta() + "\n  </head>")
    .replace(/<div id="root"><\/div>/, '<div id="root">' + homepageFallback() + "</div>");
}
