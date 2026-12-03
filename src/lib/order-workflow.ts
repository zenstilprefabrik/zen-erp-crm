export const orderWorkflowStages = [
  "TEKNIK_OFIS", "MALIYET", "MUHASEBE_AVANS", "SATINALMA", "MALZEME_BEKLENIYOR", "MALZEME_TESLIM", "BETON_FOTO", "URETIM_SIRASI",
  "URETIM", "KALITE_KONTROL", "MUHASEBE_KALAN", "SATIS_SEVK", "MONTAJ_HAZIRLIK", "SEVK", "MUSTERI_ARACI_BEKLENIYOR",
  "MUSTERI_ARACI_YUKLENDI", "SAHA_MONTAJ", "SAHA_KALITE_KONTROL", "TAMAMLANDI", "SATIS_DUZELTME", "IADE_DUZELTME", "ESKI_KAYIT",
] as const;
export type OrderWorkflowStage = (typeof orderWorkflowStages)[number];

export const workflowLabels: Record<OrderWorkflowStage, string> = {
  TEKNIK_OFIS: "Teknik Ofis Onayı", MALIYET: "Maliyet Kontrolü", MUHASEBE_AVANS: "Muhasebe · Avans Kontrolü", SATINALMA: "Satın Alma",
  MALZEME_BEKLENIYOR: "Malzeme Siparişi Verildi", MALZEME_TESLIM: "Malzemeler Teslim Alındı", BETON_FOTO: "Beton Fotoğrafı Bekleniyor",
  URETIM_SIRASI: "Üretim Sırası", URETIM: "Üretimde", KALITE_KONTROL: "Kalite Kontrol", MUHASEBE_KALAN: "Muhasebe · Kalan Ödeme",
  SATIS_SEVK: "Satış Sevk Onayı", MONTAJ_HAZIRLIK: "Montajcı Tahsis Onayı", SEVK: "Sevk ve Yükleme", MUSTERI_ARACI_BEKLENIYOR: "Müşteri Aracı Bekleniyor",
  MUSTERI_ARACI_YUKLENDI: "Müşteri Aracına Yüklendi", SAHA_MONTAJ: "Montaj yapılıyor", SAHA_KALITE_KONTROL: "Montaj Sonrası Kalite Kontrol",
  TAMAMLANDI: "Tamamlandı", SATIS_DUZELTME: "Satış Düzeltmesi Bekliyor", IADE_DUZELTME: "Düzeltme Bekliyor", ESKI_KAYIT: "Eski Sipariş Kaydı",
};

const assignedRoles: Partial<Record<OrderWorkflowStage, string[]>> = {
  TEKNIK_OFIS: ["TECHNICAL_OFFICE"], MALIYET: ["COSTING"], MUHASEBE_AVANS: ["ACCOUNTING"], SATINALMA: ["PURCHASING"],
  MALZEME_BEKLENIYOR: ["PURCHASING"], MALZEME_TESLIM: ["PURCHASING"], BETON_FOTO: ["SALES"], URETIM_SIRASI: ["PRODUCTION"],
  URETIM: ["PRODUCTION", "PRODUCTION_WORKER"], KALITE_KONTROL: ["QUALITY"], MUHASEBE_KALAN: ["ACCOUNTING"], SATIS_SEVK: ["SALES"],
  SATIS_DUZELTME: ["SALES"], MONTAJ_HAZIRLIK: ["ASSEMBLY"], SEVK: ["SHIPPING"], MUSTERI_ARACI_BEKLENIYOR: ["SALES"],
  MUSTERI_ARACI_YUKLENDI: ["SHIPPING"], SAHA_MONTAJ: ["ASSEMBLY", "SITE_CHIEF", "PRODUCTION_WORKER"], SAHA_KALITE_KONTROL: ["QUALITY"],
};
const transitions: Partial<Record<OrderWorkflowStage, OrderWorkflowStage[]>> = {
  TEKNIK_OFIS: ["MALIYET", "SATIS_DUZELTME"], MALIYET: ["MUHASEBE_AVANS", "SATIS_DUZELTME"],
  MUHASEBE_AVANS: ["SATINALMA", "SATIS_DUZELTME"], SATINALMA: ["MALZEME_BEKLENIYOR", "SATIS_DUZELTME"],
  MALZEME_BEKLENIYOR: ["MALZEME_TESLIM"], MALZEME_TESLIM: ["BETON_FOTO", "URETIM_SIRASI"], BETON_FOTO: ["URETIM_SIRASI"],
  URETIM_SIRASI: ["URETIM"], URETIM: ["KALITE_KONTROL"], KALITE_KONTROL: ["MUHASEBE_KALAN", "URETIM"],
  MUHASEBE_KALAN: ["SATIS_SEVK", "IADE_DUZELTME"], SATIS_DUZELTME: ["TEKNIK_OFIS", "MALIYET", "MUHASEBE_AVANS", "SATINALMA"],
  SATIS_SEVK: ["MONTAJ_HAZIRLIK", "SEVK"], MONTAJ_HAZIRLIK: ["SATIS_SEVK"],
  SEVK: ["SAHA_MONTAJ", "TAMAMLANDI", "MUSTERI_ARACI_BEKLENIYOR"], MUSTERI_ARACI_BEKLENIYOR: ["MUSTERI_ARACI_YUKLENDI"],
  MUSTERI_ARACI_YUKLENDI: ["SAHA_MONTAJ", "TAMAMLANDI"], SAHA_MONTAJ: ["SAHA_KALITE_KONTROL"],
  SAHA_KALITE_KONTROL: ["TAMAMLANDI"], IADE_DUZELTME: ["TEKNIK_OFIS", "MALIYET", "MUHASEBE_AVANS", "SATINALMA"],
};

export function canActOnWorkflow(role: string, stage: OrderWorkflowStage) {
  return role === "ADMIN" || role === "MANAGER" || role === "DEPARTMENT_MANAGER" || (assignedRoles[stage]?.includes(role) ?? false);
}

export function workflowTargets(current: OrderWorkflowStage, orderType: string, freightResponsibility: string, returnStage?: OrderWorkflowStage | null, isPrefab = false) {
  return orderWorkflowStages.filter((stage) => nextWorkflowStage(current, stage, orderType, freightResponsibility, returnStage, isPrefab));
}

export function nextWorkflowStage(current: OrderWorkflowStage, target: OrderWorkflowStage, orderType: string, freightResponsibility: string, returnStage?: OrderWorkflowStage | null, isPrefab = false) {
  if (current === "MALZEME_TESLIM" && target === "BETON_FOTO") return isPrefab;
  if (current === "MALZEME_TESLIM" && target === "URETIM_SIRASI") return !isPrefab;
  if (current === "BETON_FOTO") return false;
  if (current === "SATIS_DUZELTME" || current === "IADE_DUZELTME") return target === (returnStage || "TEKNIK_OFIS");
  if (current === "SATIS_SEVK") return target === (orderType === "M" ? "MONTAJ_HAZIRLIK" : "SEVK");
  if (current === "SEVK") return target === (freightResponsibility === "COMPANY" ? (orderType === "M" ? "SAHA_MONTAJ" : "TAMAMLANDI") : "MUSTERI_ARACI_BEKLENIYOR");
  if (current === "MUSTERI_ARACI_YUKLENDI") return target === (orderType === "M" ? "SAHA_MONTAJ" : "TAMAMLANDI");
  return transitions[current]?.includes(target) ?? false;
}

export function workflowDepartmentForStage(stage: OrderWorkflowStage) { return assignedRoles[stage]?.[0] || "ADMIN"; }

export const prefabWorkItemCategories = ["Panel üretimi", "Makas üretimi", "Aşık üretimi", "Sıhhi Tesisat malzemeleri", "Elektrik Tesisat Malzemeleri", "Kaplamalar", "Yalıtımlar", "Diğer işler", "Toparlama kalemleri"] as const;
export const productionTaskTemplates: Record<string, { department: string; tasks: string[] }> = {
  PREFABRIC: { department: "PRODUCTION", tasks: [] },
  CONTAINER: { department: "PRODUCTION", tasks: ["Şase imalatı", "Şase boyası", "Panel montajı", "Kapı montajı", "Pencere montajı", "Tavan montajı", "Tavan yalıtımı montajı", "Çatı kaplaması montajı", "Elektrik tesisatı", "Sıhhi tesisat", "Vitrifiye montajı", "Zemin kaplaması"] },
  STEEL_HOUSE: { department: "PRODUCTION", tasks: ["Çelik taşıyıcı imalatı", "Taşıyıcı montajı", "Çatı imalatı", "Yalıtım uygulaması", "Elektrik tesisatı", "Sıhhi tesisat", "Kapı ve pencere montajı", "Kalite ön kontrolü"] },
  CITY_FURNITURE: { department: "PRODUCTION", tasks: ["Kesim ve hazırlık", "Kaynak ve birleştirme", "Yüzey hazırlığı", "Boya ve kaplama", "Kalite ön kontrolü"] },
  HEAVY_STEEL: { department: "PRODUCTION", tasks: ["Kesim ve hazırlık", "Kaynaklı imalat", "Taşıyıcı montajı", "Yüzey hazırlığı", "Boya ve kaplama", "Kalite ön kontrolü"] },
};
export const fieldTaskTemplates: Record<string, string[]> = {
  PREFABRIC: ["Panel montajı", "Çatı montajı", "Çatı kaplaması", "Elektrik tesisatı", "Sıhhi tesisat", "Kapı montajı", "Pencere montajı", "Arakat montajı", "Merdiven montajı", "Asma tavan montajı", "Vitrifiye montajı", "İç boya", "Dış boya", "Zemin kaplaması", "Şap işi", "Mobilya işi"],
  CONTAINER: ["Konteynerlerin birleştirilmesi", "Çatı makaslarının montajı", "Çatı saclarının montajı", "Saçak ve mahya montajı", "Sahanlık montajı", "Merdiven montajı", "Sahanlık korkuluğu montajı", "İç birleşim elemanlarının montajı"],
};
