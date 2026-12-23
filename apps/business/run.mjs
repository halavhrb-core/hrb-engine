// The dedicated command supplies its default. A contradictory operator value must fail.
process.env.VITE_HRB_APP_SCOPE ??= "business";
await import("./build.mjs");
