import { NextRequest, NextResponse } from 'next/server'
import { sendAppointmentRemindersTomorrow } from '@/app/actions/appointment'

function isAuthorized(req: NextRequest): boolean {
    const userAgent = req.headers.get('user-agent') || ''
    if (userAgent.startsWith('vercel-cron')) return true

    const cronSecret = process.env.CRON_SECRET || process.env.N8N_WEBHOOK_SECRET
    if (!cronSecret) return true

    const authHeader = req.headers.get('authorization')
    if (authHeader === `Bearer ${cronSecret}`) return true

    const secretQuery = req.nextUrl.searchParams.get('secret')
    if (secretQuery === cronSecret) return true

    return false
}

/**
 * Endpoint para disparar lembretes de agendamento de amanhã (24h de antecedência).
 * Funciona de forma 100% autônoma via Z-API sem depender de N8N.
 * 
 * Exemplo de chamada:
 * POST /api/appointments/cron
 * Headers: Authorization: Bearer <CRON_SECRET>
 * Body (opcional): { "org_id": "...", "date": "YYYY-MM-DD" }
 */
export async function POST(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const body = await req.json().catch(() => ({}))
        const orgId = body.org_id
        const targetDate = body.date || body.target_date

        const result = await sendAppointmentRemindersTomorrow(orgId, targetDate)
        return NextResponse.json(result)
    } catch (error: any) {
        console.error('[API appointments/cron] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}

export async function GET(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const orgId = req.nextUrl.searchParams.get('org_id') || undefined
        const targetDate = req.nextUrl.searchParams.get('date') || undefined

        const result = await sendAppointmentRemindersTomorrow(orgId, targetDate)
        return NextResponse.json(result)
    } catch (error: any) {
        console.error('[API appointments/cron GET] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
