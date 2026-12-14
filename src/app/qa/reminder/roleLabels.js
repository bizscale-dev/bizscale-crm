export const ROLE_LABELS = {
  seo_associate: 'SEO Associates',
  senior_seo_associate: 'Senior SEO Associates',
  web_seo_associate: 'Web SEO Associates',
  writer: 'Writers',
  seo_manager: 'SEO Managers',
  web_seo_manager: 'Web SEO Managers',
  writers_manager: 'Writers Managers',
  manager: 'Managers',
  web_developer_seo: 'Web Developers',
  web_developer_executive: 'Web Developer Executives',
  graphic_designer: 'Graphic Designers',
  graphic_designer_executive: 'Graphic Designer Executives',
  hr: 'HR',
  qa: 'QA',
  support: 'Support',
};
export const roleLabel = (r) => ROLE_LABELS[r] || r;

// Roles QA can't send reminders to — used by both the page's list and the send action.
export const EXCLUDED_ROLES = ['admin', 'hr', 'manager', 'support', 'writer'];
