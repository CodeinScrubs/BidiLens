import type { Direction } from '../../packages/core/src/index.js';

/**
 * Real ChatGPT answer lines contributed in pull request #169, with the
 * direction expected there. Three of its 28 lines are left out because they
 * have no listed grammar word and resolve LTR; lines that another table already
 * holds are not repeated.
 */
export const CHATGPT_PERSIAN_LINES: ReadonlyArray<readonly [Direction, string]> = [
  ['rtl', 'یک کودک دارد: Hb 8.5، retic 12%، indirect bilirubin↑، haptoglobin↓، DAT−، splenomegaly، no spherocytes.'],
  ['rtl', 'bacteremia میتواند خیلی سریع بالا برود → sepsis / meningitis / OPSI'],
  ['ltr', '🔴 Bottom line:'],
  ['rtl', 'PK deficiency = anemia، ولی tissue oxygen delivery نسبتاً بهتر بهخاطر 2,3-BPG↑'],
  ['rtl', 'Capsule مثل یک روکش لیز و ضدچسب دور باکتری است.'],
  ['ltr', 'Unexplained chronic nonimmune hemolytic anemia'],
  ['rtl', '2,3-BPG پرتکننده O₂'],
  ['rtl', 'باکتریهای encapsulated از قبل هم میتوانند عفونت بدهند؛ تفاوت این است که spleen یکی از مهمترین جاهایی است که وقتی این باکتریها وارد خون میشوند، آنها را سریع گیر میاندازد و پاک میکند. بعد از splenectomy این خط دفاعی حذف میشود.'],
  ['ltr', 'PEP + ADP → Pyruvate + ATP'],
  ['ltr', 'IgG / IgM + C3b → phagocytosis ↑'],
  ['rtl', 'Macrophage برای بلعیدن باکتری خیلی بهتر عمل میکند وقتی باکتری با opsonin پوشانده شده باشد، مخصوصاً:'],
  ['rtl', 'Marginal-zone B cells اینها به polysaccharide capsule خیلی سریع پاسخ میدهند و عمدتاً IgM تولید میکنند.'],
  ['rtl', '🧠 تصویر ذهنی'],
  ['ltr', 'Strep pneumo'],
  ['ltr', 'glucose → glycolysis → mitochondria → lots of ATP'],
  ['rtl', 'Pyruvate kinase یکی از آن enzymeهایی است که برای RBC حیاتی است چون RBC mitochondria ندارد و تقریباً برای ATP به glycolysis وابسته است.'],
  ['rtl', '«پس قبلش چرا مشکل ایجاد نمیکنند؟»'],
  ['rtl', '«این آشغالِ بیبرق دیگه رد نمیشه.»'],
  ['rtl', '✅ واقعیت: ATP deficiency باعث کاهش بقای RBC و splenic destruction میشود.'],
  ['rtl', 'Reticulocyteها enzyme activity بیشتری نسبت به RBC پیر دارند.'],
  ['rtl', '1) Splenic macrophages خون از spleen عبور میکند و macrophageها باکتریهای opsonized را میگیرند.'],
  ['rtl', 'spherocytes ولی DAT+'],
  ['ltr', '🔑 Take-home:'],
  ['rtl', 'target-cell pattern تیپیک thalassemia ندارد']
];
