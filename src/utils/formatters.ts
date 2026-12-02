/**
 * Funções utilitárias de formatação para textos e mensagens do sistema.
 */

/**
 * Extrai apenas o primeiro nome do tutor de forma limpa e amigável para mensagens de WhatsApp.
 * Exemplo:
 * - "Giordane Fabricio Candido Tezon" -> "Giordane"
 * - "GIORDANE" -> "Giordane"
 * - "Dra. Maria Clara" -> "Dra. Maria"
 * - null / "" -> "Tutor"
 */
export function getFirstName(fullName?: string | null): string {
    if (!fullName) return 'Tutor'
    const clean = fullName.trim()
    if (!clean) return 'Tutor'
    const parts = clean.split(/\s+/)
    if (parts.length === 0 || !parts[0]) return 'Tutor'

    const titles = ['dr.', 'dra.', 'dr', 'dra', 'sr.', 'sra.', 'sr', 'sra']
    if (titles.includes(parts[0].toLowerCase()) && parts.length > 1) {
        const title = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase()
        const name = parts[1].charAt(0).toUpperCase() + parts[1].slice(1).toLowerCase()
        return `${title} ${name}`
    }

    const first = parts[0]
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
}

/**
 * Verifica se um número de telefone brasileiro é celular.
 * - Normaliza removendo não-dígitos, DDI 55 (se 12 ou 13 dígitos) e 0 inicial de DDD (se 11 ou 12 dígitos).
 * - 11 dígitos (DDD + 9 dígitos): celular se o 3º dígito (início do número) for '9'.
 * - 10 dígitos (DDD + 8 dígitos): fixos no Brasil (ANATEL) começam com 2, 3, 4 ou 5;
 *   celulares antigos de 8 dígitos começam com 6, 7, 8 ou 9.
 * - 9 dígitos (sem DDD): celular se começar com '9'.
 * - 8 dígitos (sem DDD): celular se começar com 6, 7, 8 ou 9.
 */
export function isBrazilianMobile(phone?: string | null): boolean {
    if (!phone) return false
    let digits = phone.replace(/\D/g, '')
    if (digits.length < 8) return false

    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    if ((digits.length === 11 || digits.length === 12) && digits.startsWith('0')) {
        digits = digits.slice(1)
    }

    if (digits.length === 11) {
        return digits[2] === '9'
    }
    if (digits.length === 10) {
        return ['6', '7', '8', '9'].includes(digits[2])
    }
    if (digits.length === 9) {
        return digits[0] === '9'
    }
    if (digits.length === 8) {
        return ['6', '7', '8', '9'].includes(digits[0])
    }
    return false
}

/**
 * Seleciona o melhor telefone para envio de WhatsApp entre phone_1 (principal) e phone_2 (secundário).
 * Regra de prioridade:
 * 1. Se phone_1 for celular -> retorna phone_1.
 * 2. Se phone_1 NÃO for celular (ex.: fixo ou vazio/inválido) e phone_2 for celular -> retorna phone_2.
 * 3. Se phone_1 tiver menos de 8 dígitos e phone_2 tiver >= 8 dígitos -> retorna phone_2.
 * 4. Caso contrário, retorna o que estiver preenchido (preferindo phone_1, pois fixo pode ter WhatsApp Business), ou ''.
 */
export function getBestWhatsAppPhone(phone1?: string | null, phone2?: string | null): string {
    const p1 = (phone1 || '').trim()
    const p2 = (phone2 || '').trim()
    const p1Digits = p1.replace(/\D/g, '')
    const p2Digits = p2.replace(/\D/g, '')

    if (!p1Digits && !p2Digits) return ''
    if (!p1Digits) return p2
    if (!p2Digits) return p1

    const p1Mobile = isBrazilianMobile(p1)
    const p2Mobile = isBrazilianMobile(p2)

    if (p1Mobile) return p1
    if (p2Mobile) return p2

    if (p1Digits.length < 8 && p2Digits.length >= 8) return p2
    return p1
}
