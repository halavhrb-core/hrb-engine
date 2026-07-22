import { Cog } from 'lucide-react'

export default function InDevelopment({ module }: { module: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
      <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4">
        <Cog className="w-8 h-8 text-blue-400 animate-spin" style={{ animationDuration: '3s' }} />
      </div>
      <h2 className="text-xl font-bold text-gray-800 mb-2">{module}</h2>
      <p className="text-gray-500 text-sm">In Development</p>
      <p className="text-gray-400 text-xs mt-1">هذه المنصة قيد التطوير</p>
    </div>
  )
}
