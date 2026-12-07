import { AdminCategory, CategoryInput } from '../../../shared/models/admin.models';

export interface CategoryFormModel {
  name: string;
  slug: string;
  description: string;
  icon: string;
}

export const CATEGORY_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Material Symbols ligature names: lowercase words joined by underscores. */
export const ICON_RE = /^[a-z0-9]+(_[a-z0-9]+)*$/;

/**
 * Suggested icons (any Material Symbols name works). Weighted towards electronics,
 * with general-purpose ones so the store isn't tied to one niche.
 */
export const CATEGORY_ICONS: readonly { name: string; label: string }[] = [
  { name: 'category', label: 'Category' },
  { name: 'memory', label: 'Chip' },
  { name: 'developer_board', label: 'Circuit board' },
  { name: 'electric_meter', label: 'Meter' },
  { name: 'speed', label: 'Gauge' },
  { name: 'power', label: 'Power plug' },
  { name: 'battery_charging_full', label: 'Battery' },
  { name: 'bolt', label: 'Lightning bolt' },
  { name: 'cable', label: 'Cable' },
  { name: 'settings_input_component', label: 'Connectors' },
  { name: 'sensors', label: 'Sensors' },
  { name: 'router', label: 'Networking' },
  { name: 'lightbulb', label: 'Lighting' },
  { name: 'thermostat', label: 'Temperature' },
  { name: 'science', label: 'Lab' },
  { name: 'precision_manufacturing', label: 'Machinery' },
  { name: 'handyman', label: 'Tools' },
  { name: 'construction', label: 'Construction' },
  { name: 'devices', label: 'Devices' },
  { name: 'usb', label: 'USB' },
  { name: 'inventory_2', label: 'Supplies' },
  { name: 'local_offer', label: 'Deals' },
  { name: 'new_releases', label: 'New' },
  { name: 'deployed_code', label: 'Package' },
];

export function emptyCategoryForm(): CategoryFormModel {
  return { name: '', slug: '', description: '', icon: 'category' };
}

export function toCategoryForm(c: AdminCategory): CategoryFormModel {
  return { name: c.name, slug: c.slug, description: c.description, icon: c.icon };
}

export function toCategoryInput(m: CategoryFormModel): CategoryInput {
  return {
    name: m.name.trim(),
    slug: m.slug.trim().toLowerCase(),
    description: m.description.trim(),
    icon: m.icon.trim() || 'category',
  };
}
