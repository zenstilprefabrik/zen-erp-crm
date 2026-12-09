export const tenantModules = [
  { id: "dashboard", label: "Genel Bakış" },
  { id: "customers", label: "Müşteriler" },
  { id: "meetings", label: "Görüşmeler" },
  { id: "tasks", label: "Yapılacak İşler" },
  { id: "offers", label: "Teklif Takibi" },
  { id: "orders", label: "Siparişler" },
  { id: "technical-office", label: "Teknik Ofis" },
  { id: "costing", label: "Maliyet Kontrolü" },
  { id: "accounting", label: "Muhasebe" },
  { id: "purchasing", label: "Satın Alma" },
  { id: "purchase-requests", label: "Malzeme Talepleri" },
  { id: "production", label: "Üretim" },
  { id: "quality", label: "Kalite Kontrol" },
  { id: "assembly", label: "Montaj" },
  { id: "shipping", label: "Sevk" },
  { id: "calls", label: "Arama Kayıtları" },
  { id: "calendar", label: "Takvim" },
  { id: "notifications", label: "Bildirimler" },
  { id: "reports", label: "Raporlar" },
  { id: "settings", label: "CRM Ayarları" },
] as const;

export type TenantModule = (typeof tenantModules)[number]["id"];
export const allTenantModules: TenantModule[] = tenantModules.map(({ id }) => id);

export function parseTenantModules(value: string | null | undefined): TenantModule[] {
  if (!value) return [...allTenantModules];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [...allTenantModules];
    return allTenantModules.filter((module) => parsed.includes(module));
  } catch {
    return [...allTenantModules];
  }
}

export function parseUserModules(userValue: string | null | undefined, tenantValue: string | null | undefined, role: string): TenantModule[] {
  const available = parseTenantModules(tenantValue);
  if (["ADMIN", "MANAGER", "DEPARTMENT_MANAGER"].includes(role)) return available;
  const roleModules: Partial<Record<string, TenantModule[]>> = {
    SALES: ["dashboard", "customers", "meetings", "tasks", "offers", "orders"], ACCOUNTING: ["accounting", "customers"], PURCHASING: ["purchasing", "purchase-requests"],
    TECHNICAL_OFFICE: ["technical-office"], COSTING: ["costing"], PRODUCTION: ["production"], PRODUCTION_PREFABRIC: ["production"], PRODUCTION_CONTAINER: ["production"], PRODUCTION_WORKER: ["production"],
    QUALITY: ["quality"], ASSEMBLY: ["assembly"], SITE_CHIEF: ["assembly"], SHIPPING: ["shipping"],
  };
  try {
    const parsed: unknown = userValue == null ? [] : JSON.parse(userValue);
    if (!Array.isArray(parsed)) return roleModules[role] ? available.filter((module) => roleModules[role]?.includes(module)) : [];
    return available.filter((module) => parsed.includes(module) || roleModules[role]?.includes(module));
  } catch {
    return [];
  }
}
