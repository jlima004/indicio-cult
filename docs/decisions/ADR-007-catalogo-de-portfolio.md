# ADR-007 — Catálogo de portfólio antes da integração comercial

**Decisão do PO em 28/12/2026.** D228–D236 ratificadas para CATALOG-01-A. A exceção passa a valer com o merge autorizado da PR documental. A autorização atual termina na Draft.

## Contexto

A [ordem de construção](../specs/CAPABILITY-MAP.md#ordem-de-construção) reserva o catálogo comercial para depois de NUV-24. A leitura de produtos e categorias existe, mas a [disponibilidade](../../tasks/nuvemshop/HR-04-DECISION-DOSSIER.md) e os [callbacks de privacidade](../../tasks/nuvemshop/HR-08-DECISION-DOSSIER.md) continuam pendentes. É possível avaliar navegação, filtros e apresentação de uma peça usando exclusivamente exemplos locais. O [PRD](../PRD.md) mantém o aceite de compra real no MVP comercial.

## Decisão

| ID   | Consequência                                                                                                                                  |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| D228 | Priorizar o percurso de descoberta de peças no portfólio.                                                                                     |
| D229 | Separar a demonstração local CATALOG-P da integração comercial CATALOG-F no mesmo módulo `catalog`.                                           |
| D230 | Permitir antecipar apenas CATALOG-P, sobre `foundation`, após a integração desta decisão e com autorização por etapa. CATALOG-F exige NUV-24. |
| D231 | Preservar HR-04, HR-08, NUV-10, NUV-20, NUV-24 e NUV-25, inclusive as provas exigidas em cada marco.                                          |
| D232 | Usar contrato de leitura próprio e dados sintéticos versionados. Proibir substituição automática do provedor comercial por exemplos locais.   |
| D233 | Adotar três coleções e doze peças como referência inicial sujeita à aprovação visual.                                                         |
| D234 | Usar o [sistema visual](../../DESIGN.md) vigente. Exigir aprovação de prévias desktop e mobile antes de implementar páginas.                  |
| D235 | Manter demonstração fechada por padrão e custo recorrente adicional de US$ 0.                                                                 |
| D236 | Limitar esta entrega a documentação, validação documental e publicação de uma PR Draft.                                                       |

## Precedência e alcance

As referências a `catalog` como predecessor de outros módulos continuam exigindo o marco comercial CATALOG-F. CATALOG-P é um ramo terminal. Nenhum consumidor pode usá-lo como prova de prontidão. A equipe poderá reutilizar componentes e contratos avaliados, sem tornar a demonstração um pré-requisito comercial.

O [plano Nuvemshop](../../tasks/nuvemshop/plan.md) e os seus critérios ficam intactos. A precedência de NUV-12-PARTIAL vale apenas nas entradas de NUV-22, NUV-23 e NUV-24. Permanecem NUV-12-FULL, T03-GENERAL, as provas de cobertura e os 18 critérios em NUV-25. A saída de NUV-24 habilita a avaliação de consumidores reais, cada qual sob autorização própria. NUV-25 recebe evidência desses consumidores depois.

O [ADR-006](ADR-006-identity-autenticacao-e-conta.md) e o [contrato de Identity](../specs/SPEC-identity.md#marcos-de-consolidação) continuam válidos. A conta exige C06-F e CATALOG-F. C06-P e CATALOG-P são independentes. Preservar os demais predecessores de frete, carrinho, pedidos, administração e conteúdo.

## Alternativas e consequências

Esperar por NUV-24 adiaria a avaliação da jornada visual. Reduzir NUV-10 exigiria rever a alternativa A ratificada em HR-04. Antecipar só a Home deixaria a descoberta de produtos sem prova. A opção escolhida permite avaliar a navegação com baixo custo, assumindo manutenção de exemplos e futura reconciliação com os dados reais.

A [especificação](../specs/SPEC-catalog.md) separa as evidências. Se a integração real exigir alterar o contrato, registrar as diferenças e revalidar os componentes afetados. Para abandonar a demonstração, manter o modo fechado e retirar o provedor sintético de forma independente. Nenhum dado comercial depende dele.
