import { NextRequest, NextResponse } from 'next/server'
import { sendSubscriptionDueDateReminders, renewSubscriptionsForOrg } from '@/app/actions/subscription'
import { createAdminClient } from '@/lib/supabase/admin'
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

// This endpoint is called on:
// - Day 8 of each month for due date reminders (action=reminder)
// - Day 1 of each month for monthly session renewal (action=renew)

export async function POST(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const body = await req.json().catch(() => ({}))
        const force = body.force === true || req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(8, 12)
            if (!windowCheck.allowed) {
                console.warn(`[API subscriptions/cron POST] Disparo ignorado fora da janela (8h-12h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (8h–12h BRT). Use force=true para forçar.`
                })
            }
        }

        const action = body.action || 'reminder' // 'reminder' | 'renew'
        const orgId = body.org_id // optional: run for specific org only

        if (action === 'reminder') {
            const result = await sendSubscriptionDueDateReminders(orgId)
            return NextResponse.json({ ...result })
        }

        if (action === 'renew') {
            if (orgId) {
                const result = await renewSubscriptionsForOrg(orgId)
                return NextResponse.json({ ...result })
            }

            // Run for ALL orgs that have active subscriptions
            const adminSupabase = await createAdminClient()
            const { data: orgs } = await adminSupabase
                .from('customer_packages')
                .select('org_id')
                .eq('is_subscription', true)
                .eq('is_active', true)
                .eq('paused', false)

            const uniqueOrgIds = [...new Set((orgs || []).map(o => o.org_id))]

            let totalRenewed = 0
            for (const id of uniqueOrgIds) {
                const result = await renewSubscriptionsForOrg(id)
                totalRenewed += (result as any).count || 0
            }

            return NextResponse.json({ success: true, count: totalRenewed, message: `Total de ${totalRenewed} mensalidades renovadas em ${uniqueOrgIds.length} organizações.` })
        }

        return NextResponse.json({ error: 'Ação inválida. Use "reminder" ou "renew".' }, { status: 400 })
    } catch (error: any) {
        console.error('[Subscriptions Cron]', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
    }
}

export async function GET(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const force = req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(8, 12)
            if (!windowCheck.allowed) {
                console.warn(`[API subscriptions/cron GET] Disparo ignorado fora da janela (8h-12h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (8h–12h BRT). Use force=true para forçar.`
                })
            }
        }

        const action = req.nextUrl.searchParams.get('action') || 'all' // 'reminder' | 'renew' | 'all'
        const orgId = req.nextUrl.searchParams.get('org_id') || undefined

        let renewResult: any = null
        let reminderResult: any = null

        if (action === 'renew' || action === 'all') {
            if (orgId) {
                renewResult = await renewSubscriptionsForOrg(orgId)
            } else {
                const adminSupabase = await createAdminClient()
                const { data: orgs } = await adminSupabase
                    .from('customer_packages')
                    .select('org_id')
                    .eq('is_subscription', true)
                    .eq('is_active', true)
                    .eq('paused', false)

                const uniqueOrgIds = [...new Set((orgs || []).map(o => o.org_id))]
                let totalRenewed = 0
                for (const id of uniqueOrgIds) {
                    const result = await renewSubscriptionsForOrg(id)
                    totalRenewed += (result as any).count || 0
                }
                renewResult = { count: totalRenewed, orgs: uniqueOrgIds.length }
            }
        }

        if (action === 'reminder' || action === 'all') {
            reminderResult = await sendSubscriptionDueDateReminders(orgId)
        }

        return NextResponse.json({
            success: true,
            action,
            renew: renewResult,
            reminders: reminderResult
        })
    } catch (error: any) {
        console.error('[Subscriptions Cron GET]', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
    }
}
