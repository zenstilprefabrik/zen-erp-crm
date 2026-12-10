export function accountingRecordToDto<T extends { amountCents: number }>(record: T) {
  const { amountCents, ...fields } = record;
  return { ...fields, amount: amountCents / 100 };
}
