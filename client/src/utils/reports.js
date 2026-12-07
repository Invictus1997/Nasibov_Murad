export const REPORT_REASONS = [
  { id: 'spam', label: 'Спам' },
  { id: 'copyright', label: 'Порушення авторських прав' },
  { id: 'offensive', label: 'Образливий контент' },
  { id: 'other', label: 'Інше' },
];

export const reasonLabel = (id) => REPORT_REASONS.find((r) => r.id === id)?.label ?? id;
