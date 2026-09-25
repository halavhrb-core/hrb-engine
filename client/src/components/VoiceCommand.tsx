import { useState, useRef, useCallback } from 'react'
import { Mic, MicOff, Volume2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

/**
 * HRB ENGINE V5.6 — Voice Command Component
 * Uses Web Speech API (SpeechRecognition) for hands-free operational control.
 * Supports Arabic and English voice commands.
 */

// Command mapping
const commands: Record<string, string> = {
  // Arabic commands
  'لوحة القيادة': '/',
  'الأسطول': '/logistics/fleet',
  'الشحنات': '/logistics/shipments',
  'الرحلات': '/logistics/trips',
  'السائقين': '/logistics/drivers',
  'العملاء': '/logistics/customers',
  'المالية': '/accounting',
  'الإعدادات': '/settings',
  'المخزون': '/inventory',
  'التقارير': '/reports',
  'شحنة جديدة': '/logistics/shipments',
  'رحلة جديدة': '/logistics/trips',
  // English commands
  'dashboard': '/',
  'fleet': '/logistics/fleet',
  'shipments': '/logistics/shipments',
  'trips': '/logistics/trips',
  'drivers': '/logistics/drivers',
  'customers': '/logistics/customers',
  'finance': '/accounting',
  'settings': '/settings',
  'inventory': '/inventory',
  'reports': '/reports',
  'new shipment': '/logistics/shipments',
  'new trip': '/logistics/trips',
}

interface VoiceCommandProps {
  onCommand?: (text: string, route?: string) => void
}

export default function VoiceCommand({ onCommand }: VoiceCommandProps) {
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [status, setStatus] = useState<'idle' | 'listening' | 'processing' | 'success' | 'error'>('idle')
  const recognitionRef = useRef<any>(null)
  const navigate = useNavigate()

  const startListening = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      setStatus('error')
      setTranscript('المتصفح لا يدعم التعرف على الصوت')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = 'ar-SA' // Primary: Arabic
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 3

    recognition.onstart = () => {
      setIsListening(true)
      setStatus('listening')
      setTranscript('')
    }

    recognition.onresult = (event: any) => {
      const result = event.results[event.results.length - 1]
      const text = result[0].transcript.trim().toLowerCase()
      setTranscript(text)

      if (result.isFinal) {
        setStatus('processing')
        // Match command
        const matchedRoute = commands[text] || Object.entries(commands).find(
          ([cmd]) => text.includes(cmd)
        )?.[1]

        if (matchedRoute) {
          setStatus('success')
          navigate(matchedRoute)
          onCommand?.(text, matchedRoute)
        } else {
          setStatus('idle')
          onCommand?.(text)
        }
        setTimeout(() => {
          setIsListening(false)
          setStatus('idle')
        }, 1500)
      }
    }

    recognition.onerror = (event: any) => {
      setStatus('error')
      setTranscript(event.error === 'no-speech' ? 'لم يتم اكتشاف صوت' : 'خطأ في التعرف')
      setIsListening(false)
      setTimeout(() => setStatus('idle'), 2000)
    }

    recognition.onend = () => {
      setIsListening(false)
      if (status === 'listening') setStatus('idle')
    }

    recognitionRef.current = recognition
    recognition.start()
  }, [navigate, onCommand, status])

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop()
    setIsListening(false)
    setStatus('idle')
  }, [])

  const statusColors = {
    idle: 'bg-[#1e293b] text-gray-400 hover:bg-[#334155]',
    listening: 'bg-red-500/20 text-red-400 animate-pulse',
    processing: 'bg-blue-500/20 text-blue-400',
    success: 'bg-green-500/20 text-green-400',
    error: 'bg-red-500/10 text-red-400',
  }

  return (
    <div className="relative">
      <button
        onClick={isListening ? stopListening : startListening}
        className={`p-2.5 rounded-xl transition-all ${statusColors[status]}`}
        title={isListening ? 'إيقاف الاستماع' : 'أمر صوتي'}
      >
        {isListening ? <MicOff size={18} /> : <Mic size={18} />}
      </button>

      {/* Floating transcript */}
      {(isListening || transcript) && status !== 'idle' && (
        <div className="absolute top-full left-0 right-0 mt-2 p-3 bg-[#1e293b] border border-[#334155] rounded-xl shadow-xl min-w-[200px] z-50">
          <div className="flex items-center gap-2 mb-1">
            <Volume2 size={12} className={status === 'listening' ? 'text-red-400 animate-pulse' : 'text-gray-500'} />
            <span className="text-[10px] text-gray-500">
              {status === 'listening' && 'جاري الاستماع...'}
              {status === 'processing' && 'جاري المعالجة...'}
              {status === 'success' && 'تم التنفيذ ✓'}
              {status === 'error' && 'خطأ'}
            </span>
          </div>
          {transcript && (
            <p className="text-xs text-white font-medium">{transcript}</p>
          )}
        </div>
      )}
    </div>
  )
}
