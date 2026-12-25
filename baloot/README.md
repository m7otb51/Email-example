# بلوت

لعبة بلوت سعودي: التطبيق هو الطاولة والحكم، والمخالفة مسؤولية اللاعبين.

الموجود الآن: محرك اللعب واختباراته، وطاولة تُلعب من المتصفح ضد لاعبين آليين (`client/`). اللعب عبر الإنترنت لم يُبنَ بعد، فالمحرك في هذه النسخة يعمل داخل جهاز اللاعب.

- القواعد: [BALoot_RULES](docs/BALoot_RULES.md)، [غير المحسوم](docs/UNRESOLVED_RULES.md)، [العقوبات](docs/VIOLATION_PENALTY_MATRIX.md)
- التصميم: [المتطلبات](docs/PRODUCT_REQUIREMENTS.md)، [البنية](docs/ARCHITECTURE.md)، [الحالات](docs/GAME_STATE_MACHINE.md)
- العمل: [الخطة](docs/IMPLEMENTATION_PLAN.md)، [الاختبار](docs/TESTING_PLAN.md)

يحتاج Node.js 22.18 أو أحدث: `cd engine && npm install && npm test`

بناء الواجهة: `cd client && node build.mjs`، والناتج في `client/dist` ملفات ثابتة تُرفع كما هي.
