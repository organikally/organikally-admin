/** "Asha Verma (a@example.com)": who a confirmation is about, in one line. */
export function customerLabel(o: { customer_name?: string | null; customer_email?: string | null }): string {
  const name = o.customer_name?.trim() || 'the customer';
  return o.customer_email ? `${name} (${o.customer_email})` : name;
}
