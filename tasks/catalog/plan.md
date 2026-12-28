# CATALOG-01 — Plano de entrega

[ADR-007](../../docs/decisions/ADR-007-catalogo-de-portfolio.md) · [Especificação](../../docs/specs/SPEC-catalog.md) · [Matriz de aceite](todo.md) · [Mapa](../../docs/specs/CAPABILITY-MAP.md)

**Base de planejamento** — [main após #89](https://github.com/jlima004/indicio-cult/commit/4101710007ab91e3de3f41b00aa60e490be546ef), 28/12/2026. O PO ratificou D228–D236. A única etapa autorizada é A, até publicação em Draft. As demais linhas descrevem trabalho futuro.

## Precedência

```mermaid
flowchart TD
  foundation --> A["A · contrato integrado"]
  A --> B["B · aprovação visual"]
  B --> C["C · leitura sintética"]
  C --> D["D · listagem"]
  D --> E["E · detalhe"]
  E --> F["F · busca"]
  F --> G["G · consolidação"]
  G --> P["CATALOG-P · aceite local"]
  N24["NUV-24"] --> real["CATALOG-F · integração comercial"]
  real --> conta["identity · conta"]
  C06F["C06-F"] --> conta
  real --> shipping
  real --> cart
  conta --> cart
  shipping --> cart
  conta --> orders
  real --> evidencias["Evidências para NUV-25"]
  orders --> evidencias
```

O desenho mostra as relações relevantes ao catálogo. As letras A–G identificam etapas de CATALOG-01. A etapa F trata da busca sintética. O marco CATALOG-F designa a integração real. O ramo local termina em P. O [plano Nuvemshop](../nuvemshop/plan.md) e o mapa mantêm as demais dependências, inclusive as entradas diretas de `nuvemshop` para `cart` e `orders`, HR-05 para checkout e todas as condições adicionais de NUV-25. A evidência de consumidores alimenta o encerramento integral depois que eles existem.

## Etapas e prova de saída

| Etapa              | Trabalho delimitado                                                                                                                                           | Saída para decisão do PO                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A · contrato       | ADR, mapa, SPEC, plano e tarefas                                                                                                                              | Diff documental, referências, dependências e CI da Draft. Promoção e merge separados                                       |
| B · direção visual | Após integração de A, inventariar direitos e lacunas de assets. Desenhar listagem, peça e busca em desktop e mobile, incluindo estados vazios, erro e seleção | Prévias identificadas por versão, cobertura dos estados e decisão visual explícita. Produzir imagens somente se autorizado |
| C · leitura        | Definir representação e seleção da fonte, validar exemplos sintéticos e testar falhas antes de expor rotas                                                    | Testes de contrato e prova de isolamento. Sem adapter comercial                                                            |
| D · grade          | Listagem, filtros, paginação, URL e estados de interação                                                                                                      | Testes de composição de variantes, histórico, grade e teclado. Validar navegação completa quando E existir                 |
| E · peça           | Slug, galeria, opções, medidas, relacionadas e retorno à grade                                                                                                | Exercitar percurso completo, dados incompletos e acessibilidade                                                            |
| F · busca          | Sugestões e resultados locais de peças e coleções                                                                                                             | Testar normalização, concorrência, teclado e retorno                                                                       |
| G · consolidação   | Reproduzir os percursos a partir de ambiente limpo e verificar o modo fechado                                                                                 | Dossiê com matriz, versões, capturas sanitizadas, medições e lacunas para aceite humano de P                               |

Cada avanço exige autorização específica. Planejar dados e ativos sem contratar serviços. Usar as três coleções e doze peças como referência de curadoria. Se o conjunto visível não exercitar uma fronteira, prever exemplos de teste auxiliares isolados. A seleção de seis destaques para a Home futura não cria a Home nesta frente.

## Riscos e critérios de interrupção

| Risco                              | Medida                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Dados de exemplo publicados        | Bloquear a entrega se rota, recurso estático, índice, cache, resposta do servidor ou bundle distribuído revelar a demonstração fechada |
| Dependência prematura              | Impedir importação do adapter pela fonte sintética, acesso a credenciais ou uso dos exemplos como estoque comercial                    |
| Regressão de interface             | Conferir teclado, toque, restauração dos filtros e larguras pequenas contra as prévias aprovadas                                       |
| Desvio entre exemplos e API        | Documentar diferenças em paginação, disponibilidade, slug, preços e curadoria. Reconciliar no marco comercial                          |
| Despesa ou integração não prevista | Interromper antes de contratar, acessar provedor, enviar dados ou publicar o ambiente                                                  |

Para reverter uma demonstração futura, desabilitar o modo local e provar ausência das rotas e dos dados no build padrão. Se houver vazamento de exemplos, bloquear a distribuição até remover os artefatos afetados. A etapa A pode ser revertida documentalmente sem migração.

## Trabalho comercial preservado

Manter o [dossiê de inventário](../nuvemshop/HR-04-DECISION-DOSSIER.md), o [dossiê de privacidade](../nuvemshop/HR-08-DECISION-DOSSIER.md) e os [critérios de NUV-20 a NUV-25](../nuvemshop/todo.md). HR-04 precede NUV-10. A decisão contratual de HR-08 precede NUV-20. NUV-20, NUV-21 e NUV-22 continuam no caminho para NUV-23, que também exige NUV-10. Não antecipar a validação de HR-06 ou a confirmação real de HR-08 previstas dentro de NUV-24.

A ativação real, sincronização inicial, integração de cache, medição da atualização e evidência para NUV-25 exigem plano e autorizações próprios. A demonstração não antecipa C06-F, RF-08, pilotos ou a ativação de consumidores.
