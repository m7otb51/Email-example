/**
 * كل قاعدة مختلف عليها معزولة هنا. الرقم U-xx يشير إلى UNRESOLVED_RULES.md.
 * تغيير القيمة لا يحتاج تعديل المحرك.
 */
export interface Rules {
  target: number;
  /** U-01 أشكل والمكشوفة إكة */ ashkalOnAce: boolean;
  /** U-02 أشكل في الجولة الثانية */ ashkalSecondRound: boolean;
  /** U-03 قلب حكم الإكة إلى صن لمن فات دوره */ aceFlip: boolean;
  /** U-04 دبل الصن مشروط بالمية */ sunDoubleNeeds100: boolean;
  /** U-05 لزوم الدق على الخوي للثالث */ ruffOverPartner: boolean;
  /** U-06 مضاعفة قيمة الكبوت مع الدبل */ kabootMultiplies: boolean;
  /** U-07 الكبوت المقلوب 88 */ reverseKaboot: boolean;
  /** U-08 البلوت يسقط إذا دخلت إحدى ورقتيه في مشروع غير المية */ balootVoidInAnyProject: boolean;
  /** U-09 عقوبة إعلان بلوت غير موجود */ falseBaloot: 'void' | 'qaid';
  /** U-10 عقوبة نسيان كشف المية بعد إعلانها */ unrevealedHundred: 'void' | 'qaid';
  /** U-11 أصحاب المشاريع المضافة عند تسجيل القيد */ qaidProjects: 'own' | 'all';
  /** U-12 التكويش إذا كانت تسعة نوع المكشوفة مردوفة */ kaweshWithBackedNine: boolean;
}
export const DEFAULT_RULES: Readonly<Rules> = Object.freeze({
  target: 152, ashkalOnAce: false, ashkalSecondRound: false, aceFlip: false, sunDoubleNeeds100: true,
  ruffOverPartner: true, kabootMultiplies: false, reverseKaboot: false, balootVoidInAnyProject: false,
  falseBaloot: 'void', unrevealedHundred: 'void', qaidProjects: 'own', kaweshWithBackedNine: true
});
