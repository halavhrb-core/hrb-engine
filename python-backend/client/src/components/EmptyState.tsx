import { Package, Truck, Users, MapPin, FileText, AlertTriangle, BarChart3 } from "lucide-react";

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  package: Package,
  truck: Truck,
  users: Users,
  location: MapPin,
  document: FileText,
  alert: AlertTriangle,
  chart: BarChart3,
};

interface EmptyStateProps {
  icon?: keyof typeof icons;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon = "package", title, description, action }: EmptyStateProps) {
  const Icon = icons[icon] || Package;
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
        <Icon className="w-8 h-8 text-gray-400" />
      </div>
      <h3 className="text-lg font-semibold text-gray-700 mb-2">{title}</h3>
      {description && <p className="text-sm text-gray-500 max-w-md mb-4">{description}</p>}
      {action}
    </div>
  );
}
