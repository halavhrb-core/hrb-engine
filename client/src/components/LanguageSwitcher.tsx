import { useState } from 'react'
import { Globe } from 'lucide-react'
import { languages, setLanguage, getLanguage, t, type Language } from '../lib/i18n'

export default function LanguageSwitcher() {
  const [isOpen, setIsOpen] = useState(false)
  const [current, setCurrent] = useState<Language>(getLanguage())

  const handleSelect = (lang: Language) => {
    setLanguage(lang)
    setCurrent(lang)
    setIsOpen(false)
    // Force re-render by reloading (simple approach for full i18n)
    window.location.reload()
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 p-2 rounded-xl bg-[#1e293b] hover:bg-[#334155] text-gray-400 transition-all"
        title={t("change_language")}
        aria-label={t("change_language")}
        aria-expanded={isOpen}
      >
        <Globe size={16} />
        <span className="text-[10px] font-bold">{languages.find(l => l.code === current)?.nativeName}</span>
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute top-full mt-2 start-0 bg-[#1e293b] border border-[#334155] rounded-xl shadow-xl z-50 min-w-[180px] py-1 max-h-80 overflow-y-auto">
            {languages.map((lang) => (
              <button
                key={lang.code}
                aria-pressed={current === lang.code}
                onClick={() => handleSelect(lang.code)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-[#334155] transition-colors ${
                  current === lang.code ? 'text-blue-400' : 'text-gray-300'
                }`}
              >
                <span lang={lang.code} dir={lang.dir}>{lang.nativeName}</span>
                <span className="text-[10px] text-gray-500">{lang.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
