# Frontend scaffold

هذا المجلد يطابق الهيكل المطلوب للواجهة المستقبلية:

```text
frontend/src/components
frontend/src/pages
frontend/src/services
frontend/src/hooks
frontend/src/utils
frontend/src/styles
```

## الوضع الحالي

الكود العامل حالياً لا يزال في `client/`:

- `client/src/components` للمكونات.
- `client/src/pages` للصفحات.
- `client/src/hooks` للـ hooks.
- `client/src/lib` للخدمات والأدوات.
- `client/src/index.css` للأنماط.

## قرار التنظيم

لا ننقل الواجهة الآن حتى لا نكسر Vite aliases أو إعدادات build. هذا scaffold يثبت الهيكل المستقبلي، والهجرة تتم تدريجياً بعد تحديث `vite.config.ts` و`tsconfig.json`.
