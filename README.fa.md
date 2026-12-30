<p align="center">
  <img src="docs/assets/bidilens-social.png" width="760" alt="BidiLens — نمایش ساختاری درست متن دوجهته">
</p>

# BidiLens

> کد مخزن برای [نسخهٔ 0.6.0](CHANGELOG.md) آماده شده است. پیش از ارتقا، تغییرات
> تشخیص جهت متن را بخوانید. انتشار تأییدشده در npm جداگانه گزارش می‌شود.

**نمایش متن ترکیبی فارسی، عربی، عبری و انگلیسی—بدون برعکس‌کردن متن اصلی.**

[![CI](https://github.com/CodeinScrubs/BidiLens/actions/workflows/ci.yml/badge.svg)](https://github.com/CodeinScrubs/BidiLens/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%40bidilens%2Fcore?color=cb3837&label=npm)](https://www.npmjs.com/package/@bidilens/core)
[![MIT License](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE)
[![Unicode 17.0](https://img.shields.io/badge/Unicode-17.0-8b5cf6.svg)](unicode/README.md)

[English README](README.md) · [شروع سریع و انتخاب ابزار مناسب (انگلیسی)](docs/GETTING_STARTED.md) · [امنیت](SECURITY.md) ·
[مشارکت](CONTRIBUTING.md) · [وضعیت پروژه](docs/V1_BUILD_REPORT.md)

[گالری مشکل‌ها و تصاویر واقعی قبل/بعد](docs/problem-gallery/README.md) ·
[ارزیابی آمادگی تولید و محدودیت‌های باقی‌مانده](docs/PRODUCTION_READINESS.md)

تصاویر جفت‌شده با اجرای واقعی کتابخانه در مرورگر ساخته شده‌اند؛ این تصاویر
به معنی نصب یا تأیید کتابخانه در ChatGPT نیستند. جهت خواندن و تراز فیزیکی متن
مستقل‌اند. نسخهٔ منتشرشده لزوماً شامل اصلاحات منتشرنشدهٔ این شاخه نیست.

## این درخواست را به دستیار برنامه‌نویسی بدهید

> مخزن https://github.com/CodeinScrubs/BidiLens و فایل AGENTS.md آن را بخوان.
> مشکل نمایش متن فارسی و انگلیسی را در برنامهٔ من بازتولید کن. بخشی را که پیام را
> نمایش می‌دهد پیدا کن و با کمترین تغییر ممکن مشکل را برطرف کن. برای آن آزمون بنویس.
> ترتیب نمایش عدد ۱۲٫۵، دریافت تدریجی پیام، کپی دقیق متن و حفظ چیدمان پیام‌های انگلیسی
> را بررسی کن. مواردی را که نتوانستی بررسی کنی، مشخص کن.

[راهنمای دستیار](AGENTS.md) · [نمونه‌های اتصال و آزمون](integrations/README.md) ·
[داده‌های آزمون](integrations/cases.json)

برای استفاده از داده‌ها و آزمون مرورگر لازم نیست بسته‌ای به نسخهٔ نهایی برنامه اضافه کنید.
[اصلاحات Markdown](packages/markdown/README.md#host-direction-in-this-checkout)
برای حفظ جهت تعیین‌شده، نادیده‌گرفتن متن پنهان و نمایش فهرست‌های تودرتو
در کد مخزن موجودند و در نسخهٔ 0.5.0 بستهٔ npm قرار ندارند.

## مشکل در جست‌وجوی گوگل است؟

[افزونهٔ مرورگر](apps/extension/README.md) پاسخ‌ها و نتایج فارسی، عربی، عبری و اردو را
در گوگلِ انگلیسی از راست به چپ نشان می‌دهد. زبان مرورگر و ویندوز تغییر نمی‌کند. این
افزونه هنوز در فروشگاه‌ها نیست و باید آن را خودتان نصب کنید.

## روی یک پیام امتحان کنید

[آزمایش زنده در مرورگر](https://codeinscrubs.github.io/BidiLens/) ·
[HTML بومی کافی است یا به کتابخانه نیاز دارم؟ (انگلیسی)](docs/NATIVE_OR_BIDILENS.md)

برای React فقط یک بسته نصب کنید:

```sh
npm install @bidilens/react
```

```tsx
import { BidiMessage } from '@bidilens/react';

<BidiMessage
  text="React یک کتابخانه جاوااسکریپت بسیار محبوب است."
  inheritedDirection="ltr"
  style={{ textAlign: 'left' }}
/>
```

جهت خواندن این جمله راست‌به‌چپ است، اما عمداً از سمت چپ تراز می‌شود؛
متن ذخیره‌شده تغییر نمی‌کند. مقدار `inheritedDirection` را مطابق جهت واقعی
محیط قرار دهید. اگر تراز وابسته به جهت می‌خواهید، استایل `textAlign` را حذف کنید.
در React Server Components، این کامپوننت را داخل مرز کلاینت قرار دهید.
برای متن کاملاً انگلیسی در محیط LTR، سیاست پیش‌فرض نشانه‌گذاری جهت و ایزوله‌سازی
اضافه نمی‌کند. نیازی به تغییر جهت کل برنامه یا نصب همهٔ بسته‌ها نیست.

**وضعیت انتشار:** بسته‌های وب و JavaScript با نسخهٔ `0.5.0` در npm و Android
با نسخهٔ `0.1.2` در Maven Central منتشر شده‌اند. پیاده‌سازی‌های Swift/iOS،
.NET/Windows و Rust فعلاً در سطح سورس هستند و انتشار رجیستری محسوب نمی‌شوند.

<details>
<summary>جزئیات انتشار و شواهد اعتبارسنجی</summary>

> [!IMPORTANT]
> نسخهٔ `0.5.0` بخش وب و JavaScript برای هر ۱۲ بستهٔ `@bidilens/*` در npm
> عمومی است. [گزارش اعتبارسنجی](docs/releases/npm-0.5.0.md) سورس محافظت‌شده،
> هش بسته‌ها، بررسی رمزنگاری منشأ انتشار (SLSA) و نتیجهٔ نصب مستقیم از رجیستری
> را ثبت می‌کند. این نسخه مشکلات نمایش React و Markdown را اصلاح می‌کند و
> رفتار متن معمولی چپ‌به‌راست را تغییر نمی‌دهد.
> هستهٔ Kotlin و ماژول‌های Android Views و Jetpack Compose همچنان در نسخهٔ
> `0.1.2` باقی می‌مانند؛ انتشار جداگانهٔ آن‌ها از commit
> `51dcd971efa5873a393b90cb6311c73f4315b8e8`، امضاشده و در Maven Central عمومی
> است. فایل‌های AAR، برنامهٔ نمونه، شواهد
> امضا و checksum و نتیجهٔ آزمون مصرف‌کنندهٔ تمیز از رجیستری عمومی در
> [انتشار تغییرناپذیر `android-v0.1.2`](https://github.com/CodeinScrubs/BidiLens/releases/tag/android-v0.1.2)
> ثبت شده‌اند. نسخه‌های پیشین نیز به‌صورت آرشیو تغییرناپذیر در دسترس هستند.

</details>

BidiLens یک ابزار متن‌باز و آفلاین برای نمایش درست متن‌های ترکیبی راست‌به‌چپ
و چپ‌به‌راست در رابط‌های هوش مصنوعی، Markdown، برنامه‌های وب و Android است.

این پروژه ترتیب منطقی متن را تغییر نمی‌دهد، رشته را برعکس نمی‌کند و جایگزین
الگوریتم دوجهتهٔ یونیکد نیست. BidiLens جهت پایهٔ هر بلوک را تعیین می‌کند،
بخش‌های فنی یا مخالف جهت را به‌صورت ساختاری جدا می‌کند و رندر نهایی را به
مرورگر یا موتور متن سیستم‌عامل می‌سپارد.

## مسئلهٔ اصلی

```text
React یک کتابخانه جاوااسکریپت بسیار محبوب است.
```

این جمله با `React` شروع می‌شود، اما محتوای طبیعی آن عمدتاً فارسی است؛ پس جهت
پایه باید RTL باشد. سیاست پیش‌فرض `content-majority` واژه‌های فنی مانند
`React`، نشانی وب، مسیر فایل، نسخه و دستور خط فرمان را از شواهد زبان طبیعی
کنار می‌گذارد و سپس جهت غالب را انتخاب می‌کند. اگر بیشتر حروف لاتین باشند اما فعل
و حروف ربط فارسی باشند (`spherocyte واضح ندارد`)، جهت باز هم RTL است. خود `React` نیز به‌صورت LTR
ایزوله می‌شود تا علائم نگارشی اطراف را جابه‌جا نکند.

حالت معکوس نیز درست می‌ماند:

```text
The Persian word کتاب means “book”.
```

این جمله عمدتاً انگلیسی است؛ بنابراین جهت پایه LTR است و فقط واژهٔ فارسی
ایزوله می‌شود.

## چرا CSS سراسری کافی نیست؟

`direction: rtl` سراسری پیام‌های انگلیسی را خراب می‌کند و `dir="auto"` فقط
نخستین نویسهٔ قوی را می‌بیند؛ بنابراین شروع جمله با `React` جهت اشتباه LTR را
انتخاب می‌کند. برعکس‌کردن رشته نیز ترتیب کپی، جست‌وجو، لاگ، prompt و دسترس‌پذیری
را از بین می‌برد. BidiLens جهت هر بلوک را جداگانه محاسبه می‌کند، بخش‌های فنی
را با markup معنایی ایزوله می‌کند و رشتهٔ منطقی اصلی را بدون تغییر نگه می‌دارد.

| `dir="auto"` با جهت پایهٔ اشتباه | BidiLens با جهت RTL و ایزوله‌سازی |
|---|---|
| ![نمایش اشتباه جملهٔ اصلی](tests/visual/__screenshots__/chromium/flagship-auto.png) | ![نمایش درست همان رشتهٔ منطقی](tests/visual/__screenshots__/chromium/flagship-toolkit.png) |

## امکانات موجود

- دادهٔ قابل‌بازتولید و ثابت‌شدهٔ Unicode 17.0.0؛
- تحلیل جهت، شواهد، بازه‌ها و برنامهٔ ایزوله‌سازی؛
- پردازش جریان توکن با نتیجهٔ نهایی برابر با پردازش یک‌باره؛
- جریان غنی Markdown-It با AST، HTML، ایزوله‌سازی و گزارش امنیتی نهاییِ برابر با پردازش یک‌باره؛
- اسکن امنیتی نویسه‌های کنترل دوجهته و خروجی SARIF؛
- JSON Schema نسخه‌بندی‌شده برای تبادل تحلیل، امنیت و جریان میان زبان‌ها؛
- پشتیبانی HTML، DOM، unified/remark/rehype، markdown-it، React، Vue، Svelte و Web Component؛
- ابزارهای Playwright برای سنجش جهت، ایزوله‌سازی، انتخاب منطقی، کلیپ‌بورد و هندسه؛
- ابزار خط فرمان و حالت محافظه‌کارانه برای ترمینال؛
- GitHub Action مستقل برای ممیزی امنیتی و آزمون corpus در مخزن‌های دیگر؛
- ۹۴۸ نمونهٔ آزمون جهت متن با اعتبارسنجی JSON Schema. هیچ نمونه‌ای برچسب بازبینی گویشور بومی ندارد. آزمون‌های تصویری در سه موتور مرورگر تنها بخشی از حالت‌ها را پوشش می‌دهند.
- هستهٔ Kotlin، اتصال بدون تغییر متن برای `TextView` و `EditText`، اجزای
  نمایشی و ویرایشی Compose، برنامهٔ نمونه، lint، ساخت AAR/APK و آزمون رابط کاربری
  در CI روی شبیه‌ساز API 35. [گزارش Android](android/README.md) نتایج جداگانهٔ شبیه‌ساز API 36.1 را هم ثبت کرده است.
- بستهٔ Swift با نمای خواندنی `BidiText` برای SwiftUI و اتصال‌های UIKit،
  جداسازی جهت پاراگراف از ترازبندی فیزیکی و آزمون‌های شبیه‌ساز iOS.

راهنمای نصب از Maven Central یا source، تنظیم `android:supportsRtl="true"` و نمونه‌کدهای
Compose و Views در [راهنمای Android](android/README.md) قرار دارد.

تمام بسته‌های عمومی ESM-only هستند و برای استفادهٔ سمت سرور به Node.js 22.12 یا
جدیدتر نیاز دارند. مجموعهٔ کامل `0.5.0` در
[سازمان `@bidilens` در npm](https://www.npmjs.com/org/bidilens) منتشر شده است؛
مجموعه‌های `0.4.0`، `0.3.3`، `0.3.2` و `0.3.1` نیز در دسترس‌اند.

پروژه با [مجوز MIT](LICENSE) متن‌باز است. شرایط داده‌های Unicode و بخش
Apache-2.0 پیکره در [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) حفظ شده
است. پرسش‌های ادغام را می‌توان در
[Discussions](https://github.com/CodeinScrubs/BidiLens/discussions) مطرح کرد و
گزارش امنیتی باید از مسیر
[Private Vulnerability Reporting](https://github.com/CodeinScrubs/BidiLens/security/advisories/new)
ارسال شود.

حالت مستقل Web Component منتشرشده بدون ابزار build یا import map نیز قابل
استفاده است:

```html
<script type="module" src="https://unpkg.com/@bidilens/web-component@0.5.0"></script>
<bidi-message text="React یک کتابخانه جاوااسکریپت بسیار محبوب است."></bidi-message>
```

در برنامه‌هایی که bundler دارند، ورودی عادی بسته بهتر است؛ چون bundler
می‌تواند `@bidilens/core` را میان وابستگی‌ها تکرارزدایی کند.

ورودی اصلی Web Component عمداً بدون عارضهٔ جانبی است. در پروژه‌های دارای
bundler، عنصر را صریح ثبت کنید:

```js
import { defineBidiMessageElement } from '@bidilens/web-component';

defineBidiMessageElement();
```

اگر ثبت خودکار را ترجیح می‌دهید، ورودی زیر را وارد کنید:

```js
import '@bidilens/web-component/auto';
```

## توسعه و بررسی

```bash
npm install --global corepack@0.34.1
corepack enable
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:visual
pnpm run release:check

# با JDK 21 و Android SDK
pnpm run android:check
```

## محدودیت‌های صریح

نسخهٔ فعلی بسته‌های وب و TypeScript و پیاده‌سازی بومی Android را دارد.
نسخهٔ `0.1.2` Android به‌صورت امضاشده در Maven Central منتشر شده و روی
شبیه‌ساز آزموده شده است؛ آزمون دستگاه‌های فیزیکی OEM، صفحه‌کلیدهای مختلف،
TalkBack و پایلوت محصول واقعی هنوز باقی مانده‌اند.
Flutter، React Native، SwiftUI ویرایشی، Electron، افزونهٔ VS Code، PDF و آزمون
آزمایشگاهی صفحه‌خوان‌ها هنوز ارائه نشده‌اند. مالکیت scope در npm، یکپارچگی
بسته‌ها و provenance بررسی شده‌اند؛ ممیزی مستقل و شواهد استفاده در محصول
واقعی هنوز باقی مانده‌اند.

در جریان غنی Markdown، وضعیت جهت با هر `push()` به‌روز است؛ اما AST و HTML در
نقاط کنترل هندسی به‌روز می‌شوند. `pendingSourceRange` بخش هنوز پردازش‌نشده را
مشخص می‌کند و `finish()` مرز برابری دقیق با پردازش یک‌باره است.

برای جزئیات به `docs/ARCHITECTURE.md`، `docs/LIMITATIONS.md`،
`docs/PUBLISHING.md`، `docs/ROADMAP.md` و ممیزی کامل نیازمندی‌ها در
`docs/REQUIREMENT_MATRIX.md` مراجعه کنید.
