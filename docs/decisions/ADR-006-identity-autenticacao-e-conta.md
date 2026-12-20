# ADR-006 — Autenticação de clientes antes da conta completa

**Decisão do PO em 20/12/2026.** D40–D46 ratificadas para documentação em IDENTITY-01-A. A precedência descrita aqui só entra em vigor com o merge autorizado da PR documental. Nenhuma mudança de runtime, publicação, operação de provedor ou abertura de cadastro decorre desta decisão.

## Problema

O [PRD](../PRD.md) exige autenticação (RF-07) e área do cliente (RF-08) no MVP. O [mapa anterior](https://github.com/jlima004/indicio-cult/blob/650bd72ae8894ffabb46fdc09b887df03e874918/docs/specs/CAPABILITY-MAP.md#L20) condicionava o módulo inteiro ao catálogo para poder apresentar os favoritos. A confirmação de e-mail e a recuperação não consultam peças ou pedidos. Esperar por todo o catálogo adiaria a validação desses fluxos. Remover a dependência do módulo inteiro permitiria iniciar consumidores comerciais sem as garantias de NUV-24.

## Precedência aprovada

O identificador de módulo permanece `identity`. Os dois marcos abaixo pertencem a ele. Não há um segundo cadastro, um novo provedor ou um segundo domínio de sessões.

| Marco                    | Predecessores de construção                                                                                                          | Resultado                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| RF-07 isolado            | Foundation e contrato dos templates EMAIL-01-B, decisões de viabilidade e autorização específica de implementação                    | Autenticação e sessão do cliente, perfil mínimo e termos, com testes isolados. Não certifica o fluxo hospedado.                 |
| Identity como consumidor | RF-07 e catalog, mantendo NUV-24 antes de catalog e as autorizações originais                                                        | Capacidades de conta de RF-08 sob responsabilidade de identity. A evidência de posse para consumidores exige validação própria. |
| Integrações posteriores  | Mesmos predecessores do [mapa](../specs/CAPABILITY-MAP.md) para admin, cart e orders, interpretando identity como o marco consumidor | O núcleo isolado não satisfaz nenhuma dessas dependências.                                                                      |

A construção de RF-07 não exige um envio real. Para confirmação e recuperação hospedadas, EMAIL-01-D2 depende do núcleo já implementado e validado em isolamento. D2 é condição de aceite operacional desses fluxos antes de sua ativação. Não criar uma aresta de D2 para a construção do núcleo. O transporte REST de EMAIL-01-C/D3 não substitui o SMTP de Auth.

A conta pode preparar sua estrutura protegida sem conhecer pedidos. O último pedido no painel e as rotas de pedido são integrados quando orders estiver disponível. Concluir RF-08 no produto exige essas integrações. Não tornar a lista de pedidos pronta um pré-requisito do próprio orders. A mesma regra vale para integração posterior de preferências com newsletter. O aceite dos termos do serviço é separado do consentimento de marketing.

## Alcance das decisões

| Decisão | Efeito contratual                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D40     | Permite antecipar apenas RF-07 nos termos acima.                                                                                                                                                          |
| D41     | Cinco rotas do PRD, troca PKCE no servidor e templates de B. Evidência insuficiente do tipo, leitura automática ou MIME exige nova decisão antes da ativação.                                             |
| D42     | Google e vínculo automático gerenciado. Distinguir e-mail aceito para login de posse atual da caixa para divulgar dados associados. Sem prova confiável, exigir confirmação independente antes do acesso. |
| D43     | Cliente com limite absoluto de 30 dias. Admin separado, 8 horas e 2FA. Recuperação exige revogação efetiva para dados privados e novo login.                                                              |
| D44     | Após cinco falhas, adotar progressão proposta de 1, 5 e 15 minutos, condicionada a prova de cobertura e viabilidade financeira. Sem contratação implícita.                                                |
| D45     | Perfil mínimo, versão dos termos, consentimento separado, RLS por titular e comparação conservadora de e-mails.                                                                                           |
| D46     | Somente documentação em Draft. Cadastros suspensos, confirmação preservada, D2 e D3 bloqueados.                                                                                                           |

D42 detalha a regra do [PRD §10](../PRD.md#10-autenticação-e-conta-supabase) para acesso a dados preexistentes. O vínculo entre provedores, por si só, não autoriza divulgar compras. Se o mecanismo automático permitir acesso anterior à prova exigida, bloquear a ativação de Google até resolver a lacuna.

## Compatibilidade e alternativas

- A sequência comercial continua NUV-24 → catalog → identity → orders, com evidências efetivas antes de NUV-25. Preservar os demais predecessores, os 18 critérios, NUV-12-FULL, T03-GENERAL e a prova de ausência global quando exigida. RF-07 não equivale a `IDENTITY_EVIDENCE`.
- No [grafo histórico](../../tasks/nuvemshop/NUV-DAG-01-graph.md), interpretar `IDENTITY` como consumidor. A nova condição RF-07 é adicional a `CATALOG` e `IDENTITY_AUTH`. Preservar [NUV-DAG-02](../../tasks/nuvemshop/NUV-DAG-02-evidence.md) como evidência histórica. A construção do núcleo não usa a autorização de consumidor.
- Manter a ordem antiga era possível, com o custo de adiar RF-07. Separar módulos independentes duplicaria as fronteiras de sessão. A divisão em marcos exige acompanhar dois aceites, mas mantém um único responsável pela identidade.
- Se a proposta não for integrada, permanece o mapa anterior. Após o merge, uma reversão de precedência exige nova decisão documental antes de iniciar trabalho dependente. Não há migração ou rollback de aplicação nesta PR.

## Rastreabilidade

[Contrato](../specs/SPEC-identity.md) · [Plano](../../tasks/identity/plan.md) · [Tarefas e matriz de aceite](../../tasks/identity/todo.md) · [Plano de consumidores Nuvemshop](../../tasks/nuvemshop/plan.md)
