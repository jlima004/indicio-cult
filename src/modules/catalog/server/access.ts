import 'server-only'

// A distribuição não registra uma autorização. Só a cópia de prova liga o supervisor.
export const catalogAllowed: (headers: Headers) => boolean = () => false
