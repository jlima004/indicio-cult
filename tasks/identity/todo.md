# Identity · Tarefas e matriz de aceite

[Contrato](../../docs/specs/SPEC-identity.md) · [Plano e condições H-I01 a H-I06](plan.md) · [D40–D46](../../docs/decisions/ADR-006-identity-autenticacao-e-conta.md)

A autorização atual cobre apenas a PR documental em Draft de [IDENTITY-01-B1](../../docs/specs/SPEC-identity.md#portfólio-e-aceite-de-rf-07). As caixas de A preservam o registro original anterior à integração pela [PR #77](https://github.com/jlima004/indicio-cult/pull/77). Uma tarefa descrita ou uma simulação não comprova funcionamento em produção.

## IDENTITY-01-A · Documentação em Draft

- [x] A01 · Registrar a divisão entre RF-07 e RF-08, os predecessores e a regra de precedência após integração.
- [x] A02 · Especificar estados de conta, cinco rotas, finalidade de recuperação, sessões, termos e matriz T01–T14.
- [x] A03 · Relacionar os marcos ao plano dos consumidores e preservar o histórico NUV-DAG-01/02.
- [ ] A04 · Rever o diff final, registrar CI e revisão independente no histórico da PR. Resolver ou adjudicar achados antes de propor integração.
- [ ] A05 · Aguardar decisão específica sobre promoção e merge. Não publicar em produção.

## B01 e B1 · Viabilidade e portfólio

- [x] B01 · Análise de viabilidade concluída em 20/12/2026. Direções de desenho registradas em D47–D52. Nenhum teste T01–T14 executado.
- [ ] B1 · Conferir mapa, contrato, plano e matriz, publicar em Draft e acompanhar a CI. Aguardar decisão humana sobre integração.

## Trabalho futuro sem autorização de execução

Com B1 integrada, foundation e EMAIL-01-B, a autorização explícita de código para C01 permite começar sem Google real, SMTP externo ou plano pago. Confirmar o escopo autorizado antes de cada incremento. Configuração e migrações exigem decisões próprias.

| Tarefa                                | Depende de                                        | Entrega e aceite                                                                                                                                    |
| ------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 · Sessão e autorização            | B1 integrada e autorização explícita de C01       | Começar pelos casos negativos de T01, T09 e T11. Cliente por requisição, principal validado, manutenção, cookies e cache.                           |
| C02 · Perfil, termos e RLS            | C01 e decisão específica de schema (H-I04)        | Perfil idempotente, termos versionados, bloqueio de estado incompleto. T02, T05, T10.                                                               |
| C03 · Cadastro e entrada por senha    | C02, desenho de D50 e EMAIL-01-B                  | Formulários e controles de abuso, adaptação de erros e confirmação simulada. T02, T03, T06.                                                         |
| C04 · Callback compartilhado e Google | C02 e desenho local de H-I03/H-I05                | PKCE, destino seguro, Google sintético, vínculo, troca única e posse. T04, T05. Integrar também a confirmação de C03 antes de fechar C.             |
| C05 · Recuperação e saída             | C03 e C04                                         | Finalidade restrita, validade, alteração de senha, revogação e saída local/global. T07–T09.                                                         |
| C06 · Revisão do núcleo               | C01 a C05                                         | T01–T13 em isolamento, com T12 limitado à fronteira. Rever acessibilidade, concorrência, sessão, bundle e telemetria. Registrar lacunas hospedadas. |
| D01 · Piloto SMTP                     | C06, H-I06 e autorização expressa para D2         | Confirmação e recuperação. T03, T04, T07, T08 e T14. Não iniciar o piloto com o cadastro público reaberto implicitamente.                           |
| D02 · Google hospedado                | C06, H-I06, atestação e autorização de OAuth      | Escopos, termos, cancelamento, vínculo, titularidade e destinos em ambiente controlado. T04, T05, T08–T11.                                          |
| D03 · Aceite operacional de RF-07     | D01 e D02, limites e restrições comprovados       | Reconciliar testes locais e hospedados, incluindo Auth direto em T06 e limite absoluto em T09. Não autoriza abertura pública.                       |
| E01 · Conta como consumidor           | C06, catalog após NUV-24 e autorização específica | Dados, endereços, favoritos, comunicações, e-mail secundário verificado, reverificação na troca, reautenticação e exclusão. Manter T10 e T13.       |
| E02 · Integração de RF-08             | E01 e consumidores aplicáveis                     | Painel, pedidos e integrações com evidência efetiva. T12 exige orders. A compra sem conta continua disponível.                                      |
| F01 · Decisão de abertura             | Aceites de release, D03 e E02 no alcance do MVP   | Autorização humana separada para produção e cadastros. Sem exceções automáticas.                                                                    |

O aceite dos papéis e 2FA administrativos cabe a admin. C06 não satisfaz a dependência de identity para admin, cart ou orders. A conclusão comercial de E02 não é predecessora de orders. A execução de qualquer etapa com efeito externo exige delimitação específica.

## Matriz de aceite

Os casos abaixo definem o que deverá ser demonstrado. Nenhum caso funcional foi executado nesta revisão documental. Começar com dados sintéticos, sem saída externa, e usar integração local isolada apenas após autorização. O comportamento do provedor hospedado exige evidência própria.

| Caso | Cenário                                                                                | Evidência de aceite                                                                                                                                                                    |
| ---- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01  | Visitante, manutenção e acesso privado                                                 | Checkout convidado preservado. Cliente sem sessão redirecionado de forma segura. Endpoints operacionais e webhooks intactos. Cliente comum não acessa admin.                           |
| T02  | Nome, termos, limites de senha, endereço repetido, cadastro suspenso                   | Rejeição de senha com 7 e aceitação do mínimo 8 sob política acordada. Nenhum cadastro real durante a contenção. Resposta sem enumeração. Newsletter opcional inicialmente desmarcada. |
| T03  | Confirmação, falha SMTP, scanner, segundo clique e link expirado                       | Nenhum dado de conta antes de verificação e conclusão. Pré-abertura não pode resultar em sessão indevida. Link consumido prematuramente exige revisão de UX e do template.             |
| T04  | PKCE em navegador de origem, novo dispositivo, duas abas, retorno inválido, erro OAuth | Uma troca por código, nenhuma troca de finalidade ou de titular. Destino externo rejeitado. Falha de persistência não vira sucesso.                                                    |
| T05  | Google novo, existente, vinculado, cancelado, e-mail sem prova atual                   | Uma conta coerente por identidade. Aceite de termos no primeiro acesso. Nenhuma divulgação de dados sem prova suficiente.                                                              |
| T06  | Falhas de 1 a 7, sucesso posterior, reinício e múltiplas réplicas                      | Progressão e expiração deterministicamente testadas, sem penalidade por indisponibilidade do provedor. Cobertura direta do Auth documentada.                                           |
| T07  | Recuperação conhecida e desconhecida, fluxo comum, reuso e expiração                   | Resposta neutra. Acesso a redefinição só com recuperação válida. Expiração do link e do código demonstradas separadamente.                                                             |
| T08  | Sessões A e B, saída local, saída global e recuperação concluída                       | Saída local preserva B. Após revogação, sessões anteriores não renovam e não acessam dados privados, inclusive sob JWT residual. Falha parcial visível à operação.                     |
| T09  | Antes e após o limite de 30 dias, renovação intermediária, conta incompleta            | Validade respeitada sem ampliação por refresh. Nenhuma herança de permissões administrativas.                                                                                          |
| T10  | RLS para visitante e dois titulares, tentativa de trocar proprietário e acesso direto  | Cada titular lê e altera apenas dados permitidos. Sem acesso cruzado, edição de prova de posse ou elevação de papel.                                                                   |
| T11  | Duas sessões, cache, navegação, retorno e erro                                         | Sem vazamento entre pessoas, sem resposta privada compartilhada, cookies e cabeçalhos preservados. Sem PII ou segredos nos destinos de observabilidade.                                |
| T12  | Contato de pedido divergente, secundário pendente, lista incompleta                    | Contrato do consumidor recusa associação ambígua. Nenhuma conclusão de ausência a partir de busca parcial. Prova integrada pertence a orders.                                          |
| T13  | Teclado, leitor de tela, telas pequenas e reentrada                                    | Mensagens acessíveis e neutras, foco previsível, saída segura e um único evento elegível de cadastro.                                                                                  |
| T14  | Futuro piloto D2, exclusivamente com autorização própria                               | Inspeção separada de MIME, texto/HTML, autenticação no receptor, entrega, abertura humana, troca PKCE, sessão e descarte. Sem usar REST como contingência.                             |

### Onde produzir a evidência

| Caso | Simulação em C                           | Integração local autorizada em C                                        | Prova posterior                                                                          |
| ---- | ---------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| T01  | Visitante e papel inválido               | Rotas, manutenção e autorização por recurso                             | Conferir isolamento no ambiente dos pilotos                                              |
| T02  | Entradas inválidas e duplicadas          | Perfil, termos e concorrência no banco                                  | Verificar política efetiva de cadastro e senha sem reabertura pública                    |
| T03  | Falha SMTP e pré-abertura                | Confirmação via Mailpit e reuso do link                                 | D01 com mensagem gerenciada                                                              |
| T04  | Destinos e intenções adulterados         | Navegadores, abas, PKCE e falha de cookies                              | Retornos reais em D01 e D02                                                              |
| T05  | Google sintético, colisão e cancelamento | RLS após vínculo sintético sem prova de posse                           | Só D02 comprova OAuth hospedado e vínculo real                                           |
| T06  | Relógio, erros de transporte e bloqueios | Estado atômico compartilhado entre réplicas e reinícios                 | Provar chamadas diretas ao Auth hospedado para D03. O teste local não cobre esse caminho |
| T07  | Respostas neutras e relógios distintos   | Mailpit, link de 1 h e código único de 5 min                            | D01 com recuperação de finalidade restrita                                               |
| T08  | Falha parcial de revogação               | Duas sessões, JWT residual, acesso direto e novo login após recuperação | Confirmar revogação hospedada em D01 e D02                                               |
| T09  | Limite absoluto e renovação              | Negar acesso no limite de 30 dias mesmo com token renovado              | Demonstrar prazo e recusa no ambiente autorizado                                         |
| T10  | Troca de titular                         | RLS e acesso direto com dois titulares, inclusive em recuperação        | Revalidar políticas hospedadas e D42 em D02                                              |
| T11  | Erros e destinos indevidos               | Dois navegadores, cookies, cache privado e telemetria                   | Inspecionar retornos dos pilotos                                                         |
| T12  | Apenas contrato sintético                | Sem integração até orders                                               | Orders deve provar posse, divulgação autorizada e cobertura                              |
| T13  | Reentrada e duplicação de evento         | Navegador e tecnologias assistivas                                      | Revalidar nas telas integradas de conta                                                  |
| T14  | Sem aceite simulado                      | Mailpit não comprova entrega externa                                    | Exclusivo do piloto SMTP D2 autorizado (D01)                                             |

## Provas negativas obrigatórias

- T03 e T07 devem distinguir recusa pelo provedor de falha no callback. A simples ausência do verifier ou o vencimento do código não demonstram expiração do link. Separar os relógios de validade.
- T04 precisa demonstrar que adulterar o destino, trocar a aba ou apresentar uma sessão comum não habilita recuperação. Nenhuma resposta com sessão pode ser compartilhada em cache.
- T05 e T10 exigem duas identidades sintéticas. Mesmo após vínculo automatizado, nenhuma leitura ou escrita de recurso alheio, pendente ou protegido por prova adicional pode ocorrer.
- T06 deve testar a quinta, a sexta e a sétima falha, o limite da janela, solicitações durante a suspensão, sucesso posterior, concorrência e indisponibilidade do contador. Não prolongar a suspensão com tentativas já bloqueadas.
- T08 e T09 devem distinguir exclusão de cookie, revogação de refresh token e autorização de acesso com JWT residual. Conferir também a fronteira exata dos 30 dias e o limite separado de admin no módulo responsável.
- T12 preserva a incompletude de NUV-13. Pedido ausente de uma página não prova ausência global. Não usar `Order.contactEmail` fora do servidor.
- T14 exige evidências independentes de solicitação, aceite, entrega e recebimento, sem mensagem bruta. Um convite anterior não satisfaz este teste.
