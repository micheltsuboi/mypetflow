/**
 * Utilitários para detecção e prevenção de cadastros duplicados de tutores.
 */

export interface TutorDuplicateCandidate {
    id: string
    name: string
    phone_1: string | null
    phone_2: string | null
    cpf_cnpj: string | null
    physical_file_number: string | null
    email?: string | null
    cep?: string | null
    address?: string | null
    neighborhood?: string | null
    city?: string | null
    instagram?: string | null
    birth_date?: string | null
    user_id?: string | null
    created_at?: string
    pets?: { name: string }[]
}

export interface TutorDuplicateMatch {
    tutor: TutorDuplicateCandidate
    reasons: string[]
    isBlocking: boolean
    requiresConfirmation: boolean
}

export function normalizeTutorText(value?: string | null): string {
    if (!value) return ''
    return value
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
}

export function normalizeTutorDigits(value?: string | null): string {
    if (!value) return ''
    return value.replace(/\D/g, '')
}

export function normalizeTutorPhone(value?: string | null): string {
    let digits = normalizeTutorDigits(value)
    if (digits.length < 8) return ''
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    if ((digits.length === 11 || digits.length === 12) && digits.startsWith('0')) {
        digits = digits.slice(1)
    }
    return digits.length >= 8 ? digits : ''
}

export function normalizeTutorCpfCnpj(value?: string | null): string {
    const digits = normalizeTutorDigits(value)
    if (digits.length < 11) return ''
    if (/^0+$/.test(digits)) return ''
    return digits
}

export function levenshteinDistance(a: string, b: string): number {
    if (a === b) return 0
    if (!a.length) return b.length
    if (!b.length) return a.length

    const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
    const curr = new Array<number>(b.length + 1)

    for (let i = 1; i <= a.length; i++) {
        curr[0] = i
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1
            curr[j] = Math.min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost
            )
        }
        for (let j = 0; j <= b.length; j++) {
            prev[j] = curr[j]
        }
    }

    return prev[b.length]
}

export function findMatchingDuplicateTutors(
    existing: TutorDuplicateCandidate[],
    input: {
        name?: string | null
        phone?: string | null
        phone_2?: string | null
        cpf_cnpj?: string | null
        physical_file_number?: string | null
        excludeId?: string | null
    }
): TutorDuplicateMatch[] {
    const inputCpf = normalizeTutorCpfCnpj(input.cpf_cnpj)
    const inputPhones = new Set(
        [normalizeTutorPhone(input.phone), normalizeTutorPhone(input.phone_2)].filter(Boolean)
    )
    const inputFile = (input.physical_file_number || '').trim().toLowerCase()
    const inputName = normalizeTutorText(input.name)
    const inWords = inputName.split(' ').filter(Boolean)

    const matches: TutorDuplicateMatch[] = []

    for (const candidate of existing) {
        if (input.excludeId && candidate.id === input.excludeId) continue

        const reasons: string[] = []
        let isBlocking = false
        let requiresConfirmation = false

        const cCpf = normalizeTutorCpfCnpj(candidate.cpf_cnpj)
        if (inputCpf && cCpf && inputCpf === cCpf) {
            reasons.push('Mesmo CPF/CNPJ')
            isBlocking = true
            requiresConfirmation = true
        }

        const cPhones = [
            normalizeTutorPhone(candidate.phone_1),
            normalizeTutorPhone(candidate.phone_2)
        ].filter(Boolean)
        if (inputPhones.size > 0 && cPhones.some(p => inputPhones.has(p))) {
            reasons.push('Mesmo telefone')
            requiresConfirmation = true
        }

        const cFile = (candidate.physical_file_number || '').trim().toLowerCase()
        if (inputFile && cFile && inputFile === cFile) {
            reasons.push('Mesma ficha física')
            requiresConfirmation = true
        }

        const cName = normalizeTutorText(candidate.name)
        if (inputName.length >= 3 && cName.length >= 3) {
            if (inputName === cName) {
                reasons.push('Mesmo nome')
                requiresConfirmation = true
            } else if (inputName.length >= 5) {
                const cWords = cName.split(' ').filter(Boolean)
                const similarWords =
                    inWords.length >= 2 &&
                    cWords.length >= 2 &&
                    inWords[0] === cWords[0] &&
                    (levenshteinDistance(inWords[inWords.length - 1], cWords[cWords.length - 1]) <= 2 ||
                        levenshteinDistance(inWords[1], cWords[1]) <= 2)
                const prefixMatch =
                    inputName.length >= 6 &&
                    (cName.startsWith(`${inputName} `) || inputName.startsWith(`${cName} `))

                if (similarWords || prefixMatch) {
                    reasons.push('Nome muito parecido')
                }
            }
        }

        if (reasons.length > 0) {
            matches.push({
                tutor: candidate,
                reasons,
                isBlocking,
                requiresConfirmation
            })
        }
    }

    matches.sort((a, b) => {
        if (a.isBlocking !== b.isBlocking) return a.isBlocking ? -1 : 1
        if (a.requiresConfirmation !== b.requiresConfirmation) return a.requiresConfirmation ? -1 : 1
        return b.reasons.length - a.reasons.length
    })

    return matches.slice(0, 5)
}
