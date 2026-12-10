import { NextRequest, NextResponse } from 'next/server'
import { sendAppointmentRemindersTomorrow } from '@/app/actions/appointment'
import { checkBrazilCronWindow } from '@/lib/cron-guard'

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
        const force = body.force === true || req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(11, 15)
            if (!windowCheck.allowed) {
                console.warn(`[API appointments/cron POST] Disparo ignorado fora da janela (11h-15h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (11h–15h BRT). Use force=true para forçar.`
                })
            }
        }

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
        const force = req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(11, 15)
            if (!windowCheck.allowed) {
                console.warn(`[API appointments/cron GET] Disparo ignorado fora da janela (11h-15h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (11h–15h BRT). Use force=true para forçar.`
                })
            }
        }

        const orgId = req.nextUrl.searchParams.get('org_id') || undefined
        const targetDate = req.nextUrl.searchParams.get('date') || undefined

        const result = await sendAppointmentRemindersTomorrow(orgId, targetDate)
        return NextResponse.json(result)
    } catch (error: any) {
        console.error('[API appointments/cron GET] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
