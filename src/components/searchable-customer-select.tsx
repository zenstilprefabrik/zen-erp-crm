"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

export type SelectCustomer = { id: string; name: string; code: string };

export function SearchableCustomerSelect({ customers, value, onChange, required = false, optionalLabel = "Müşteri seçin" }: { customers: SelectCustomer[]; value: string; onChange: (value: string) => void; required?: boolean; optionalLabel?: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [remoteCustomers, setRemoteCustomers] = useState<SelectCustomer[]>([]);
  const selected = customers.find((customer) => customer.id === value);
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/customers?q=${encodeURIComponent(term)}&limit=100`, { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : { customers: [] }).then((data) => setRemoteCustomers(data.customers || [])).catch(() => {});
    }, 160);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("tr-TR");
    const available = term.length >= 2 ? [...remoteCustomers, ...customers] : customers;
    const unique = [...new Map(available.map((customer) => [customer.id, customer])).values()];
    return unique.filter((customer) => !term || `${customer.name} ${customer.code}`.toLocaleLowerCase("tr-TR").includes(term)).slice(0, 100);
  }, [customers, query, remoteCustomers]);
  return <div className="customer-combobox">
    <input type="hidden" name="customerId" value={value}/>
    <div className="customer-combobox-input"><Search size={15}/><input role="combobox" aria-label="Müşteri ara ve seç" aria-expanded={open} aria-controls="customer-options" required={required} value={open ? query : selected ? `${selected.name} · ${selected.code}` : ""} placeholder={selected && !open ? `${selected.name} · ${selected.code}` : "Müşteri ara…"} onFocus={() => { setQuery(""); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); setQuery(""); } if (event.key === "Enter" && filtered[0]) { event.preventDefault(); onChange(filtered[0].id); setOpen(false); setQuery(""); } }} onBlur={() => window.setTimeout(() => setOpen(false), 120)} /></div>
    {open && <div className="customer-combobox-options" id="customer-options" role="listbox">{!required && <button type="button" role="option" aria-selected={!value} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(""); setOpen(false); setQuery(""); }}>{optionalLabel}</button>}{filtered.map((customer) => <button type="button" role="option" aria-selected={customer.id === value} key={customer.id} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(customer.id); setOpen(false); setQuery(""); }}>{customer.name}<small>{customer.code}</small></button>)}{!filtered.length && <div className="customer-combobox-empty">Eşleşen müşteri bulunamadı.</div>}</div>}
  </div>;
}
