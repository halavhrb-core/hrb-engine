export default function SystemHealth() {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="p-3 rounded-lg bg-green-50 border border-green-200">
        <p className="text-xs text-green-600">API Server</p>
        <p className="text-sm font-bold text-green-700">Online</p>
      </div>
      <div className="p-3 rounded-lg bg-green-50 border border-green-200">
        <p className="text-xs text-green-600">Database</p>
        <p className="text-sm font-bold text-green-700">Connected</p>
      </div>
      <div className="p-3 rounded-lg bg-green-50 border border-green-200">
        <p className="text-xs text-green-600">Storage</p>
        <p className="text-sm font-bold text-green-700">OK</p>
      </div>
      <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
        <p className="text-xs text-blue-600">Version</p>
        <p className="text-sm font-bold text-blue-700">V6.0</p>
      </div>
    </div>
  );
}
