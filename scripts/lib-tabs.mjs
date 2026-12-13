// Result views are grouped (Overview · Cash flow · Returns · Risk · Diligence); this maps a view name to its group and sub-tab.
const MAP = {
  Overview: ['overview', null], Projections: ['cash', 'Projections'], Debt: ['cash', 'Debt'],
  Returns: ['returns', 'Returns'], 'Value creation': ['returns', 'Value creation'], Sensitivity: ['returns', 'Sensitivity'],
  'Red flags': ['risk', 'Red flags'], Risk: ['risk', 'Simulation'], Simulation: ['risk', 'Simulation'], 'Industry data': ['risk', 'Industry data'],
  Diligence: ['diligence', null],
};
export async function openTab(page, name) {
  const [group, sub] = MAP[name] ?? [null, name];
  if (group) await page.locator('#tab-g-' + group).click();
  if (sub) await page.locator('.subtabs-row').getByRole('tab', { name: new RegExp('^' + sub) }).click();
}
