# SPEC-catalog — Descoberta de peças

**CATALOG-01-A · 28/12/2026.** Contrato documental. O [ADR-007](../decisions/ADR-007-catalogo-de-portfolio.md) define a precedência. A implementação, a avaliação visual e os dois aceites continuam pendentes.

[Mapa](CAPABILITY-MAP.md) · [Plano](../../tasks/catalog/plan.md) · [Matriz de aceite](../../tasks/catalog/todo.md) · [PRD §§9.3–9.5, 13–15 e 19](../PRD.md)

## Resultados esperados

Em CATALOG-P, uma pessoa abre `/pecas`, refina a grade, compartilha a URL local, inspeciona uma peça e volta à mesma seleção. Em `/busca`, encontra a mesma peça sem precisar digitar acentos. Todo preço, opção ou medida que aparece na demonstração é ilustrativo. O percurso termina na descoberta.

| Requisito                | CATALOG-P, ambiente isolado                                     | CATALOG-F, após NUV-24                                                                     |
| ------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| RF-01 · obrigatório      | Listagem, filtros e ordenação sobre conjunto sintético completo | Produtos e categorias reais, disponibilidade validada, cobertura e curadoria reconciliadas |
| RF-02 · obrigatório      | Galeria, texto, opções ilustrativas, guia e relacionadas        | Peça e variantes reais, apresentação comercial, SEO e dados estruturados verificados       |
| RF-06 · obrigatório      | Fora da demonstração. Testar separação entre fontes             | Consumir `product/updated`, medir atualização e demonstrar recuperação                     |
| RF-15 · desejável no PRD | Busca local de peças e coleções, incluída em P                  | Validar busca na fonte comercial e integrar textos quando `content` estiver disponível     |

CATALOG-P não encerra requisitos comerciais. A primeira série comercial de 6–10 peças do PRD §19 continua independente das doze peças de exemplo. As referências a integrações posteriores mantêm seus próprios aceites, sem criar dependência circular.

## Isolamento

- Por padrão, as rotas da demonstração respondem 404 em operação normal. Não expor navegação, sugestões, imagens de teste, dados de exemplo em bundles públicos, sitemap, feeds ou metadados de oferta. Preservar precedência de manutenção e endpoints operacionais.
- Só habilitar a demonstração por configuração explícita de servidor em ambiente local isolado. Restringir a execução ao loopback. Consulta, cookie, cabeçalho ou variável pública do cliente não podem escolher a fonte. Configuração ausente, inválida ou contraditória mantém o modo fechado.
- Identificar em todas as páginas o uso de dados fictícios e a impossibilidade de compra. Excluir a demonstração de indexação. Não publicar as imagens de exemplo em caminhos públicos incondicionais. Não registrar compras, enviar eventos externos ou serializar credenciais.
- Isolar dados em memória, cache e artefatos de build. Demonstrar que uma execução local seguida de uma execução padrão não reapresenta o catálogo. A origem comercial inválida ou indisponível nunca seleciona dados sintéticos.
- Dispensar sessão, credencial de loja, banco adicional, worker, webhook, transporte de e-mail, busca hospedada e acesso a Nuvemshop, Reserva INK ou Supabase. Nenhuma solicitação de negócio externa durante a demonstração.

## Contrato de leitura

O servidor de `catalog` oferece listagem, detalhe por slug e busca por texto. O contrato é próprio do módulo. A página recebe apenas dados de apresentação. Componentes de cliente ficam restritos à interação. Não importar o adapter, nem seus tipos, no cliente. A fonte local não passa pelo adapter. O [ADR-001](../decisions/ADR-001-stack-frontend-cache-estado-e-deploy.md) orienta renderização e cache.

| Entrada                 | Resultado esperado                                                           | Condição de erro ou ausência                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Filtros, ordem e página | Peças elegíveis ordenadas, seleção normalizada e indicação de próxima página | Distinguir zero resultados, erro de leitura e resultado incompleto                                                         |
| Slug canônico           | Uma peça, variantes e referências de relacionadas                            | Slug inválido ou comprovadamente ausente dá 404. Ambiguidade impede seleção arbitrária. Falha de origem não prova ausência |
| Termo de busca          | Grupos de peças e coleções visíveis, com destino navegável                   | Termo curto não dispara sugestões. Resposta antiga não substitui consulta recente                                          |

**Identidade e curadoria.** Manter identificador estável separado do slug, texto localizado em PT-BR, coleção, temas, ordem curatorial, data e imagens com descrição alternativa. Validar unicidade, vínculos e correspondência entre opções e variantes. A referência visual inicial usa Narrativas Psicológicas, Curadoria Auteur e Biblioteca Noturna. As imagens e os textos exigem procedência e aprovação próprias. Nenhum material é produzido na etapa A.

**Descoberta.** Uma peça visível participa da listagem, das sugestões e das relacionadas. Uma peça não listada admite apenas acesso direto. Uma peça oculta fica fora desses percursos, inclusive do detalhe demonstrativo. Não revelar categorias ocultas ou ocultas por herança. Nenhum desses estados determina estoque.

**Preço e opções.** Preservar valores monetários decimais exatos em BRL. Usar promoção válida apenas com preço regular válido. Preço ausente nunca vira zero. Em P, exibir preço ilustrativo ou indicação de preço indisponível. Indicar variação entre opções sem atribuir o menor preço a todas. Uma combinação sem preço não passa por filtro numérico. Exemplos podem marcar opções selecionáveis ou desabilitadas. Não modelar ou deduzir inventário do provedor.

## Experiência local

### Listagem

- Grade de duas colunas no celular e três ou quatro no desktop. Cartão com imagem principal, alternativa quando disponível, título, coleção e preço. Informações essenciais acessíveis sem hover.
- Filtros de coleção, tema, cor, tamanho e faixa de preço. Combinar dimensões por interseção e valores da mesma dimensão por união. Uma única variante elegível deve satisfazer cor, tamanho e preço simultaneamente.
- Ordenar por curadoria inicialmente, por mais recentes ou preço. Definir desempate estável por identificador, usar o menor preço elegível na ordenação e deixar itens sem preço ao final em ambas as direções.
- Preservar seleção, ordenação e paginação por botão na URL. Alterar filtro reinicia a paginação. Recarregar, voltar e avançar devem reproduzir a seleção. Limitar entradas, rejeitar faixas invertidas com orientação e oferecer limpeza dos filtros.
- Diferenciar carregamento, erro recuperável e seleção vazia. Mostrar o caminho para recuperar a grade sem remover filtros silenciosamente.

### Página da peça

- Galeria com miniaturas, ampliação e descrição das imagens. Preservar foco na abertura e devolver foco ao fechar. Exibir título, coleção, texto autoral de 60–150 palavras e detalhes sobre tecido, impressão e cuidados.
- Seletores de cor e tamanho com estado explícito. Combinações impossíveis permanecem visíveis e desabilitadas. Atualizar imagem e preço da seleção. Ao trocar de cor, invalidar seleção incompatível com explicação acessível.
- Guia em centímetros por modelagem, com medidas ilustrativas. Mostrar até quatro peças elegíveis da mesma coleção, excluindo a atual e duplicatas. Se houver menos, mostrar só as existentes.
- Omitir ações sem destino funcional. Sem parcelamento real, quantidade de compra, favoritos persistentes, cotação, mini-carrinho ou checkout. A aplicação comercial preserva esses requisitos nos módulos responsáveis.

### Busca

A partir de dois caracteres úteis, comparar texto sem distinção de caixa e acentos. Preservar grafia de exibição, oferecer sugestões acessíveis por teclado e permitir fechar com Escape. Resultados de coleção apontam para a listagem filtrada. A busca em textos editoriais depende de `content`. Nenhuma consulta cria conta ou modifica estado comercial.

## Qualidade e limites

Aplicar [DESIGN.md](../../DESIGN.md) e os [tokens](../../src/styles/tokens.md). Aprovar prévias antes das páginas. Validar 320, 390, 720 e 1440 px, teclado, foco, contraste, alternativas textuais, toque e retorno do navegador. Declarar separadamente os ensaios manuais ausentes. Planejar imagens responsivas, espaço reservado e carregamento prioritário apenas do conteúdo essencial.

O PRD mantém WCAG 2.1 AA, Lighthouse mobile ≥ 90 e, no percentil 75 das sessões móveis, LCP ≤ 2,5 s, INP ≤ 200 ms e CLS ≤ 0,1. Relatar laboratório e campo separadamente. Medição local não certifica experiência em produção. Preparar a verificação de `view_item` com coletor substituído, sem publicação externa.

## Integração comercial futura

1. Após NUV-24 e autorização específica, reconciliar o [contrato da Nuvemshop](SPEC-nuvemshop.md) com as operações de [produtos](../../src/modules/nuvemshop/server/products.ts) e [tipos](../../src/modules/nuvemshop/server/types.ts). Listagem paginada e detalhe por ID exigem resolução explícita de slug, tratamento de handle ausente ou repetido e estratégia de cobertura antes de filtros globais. Uma página incompleta não prova ausência.
2. Preservar HR-04 e NUV-10 para disponibilidade real. Não inferir estoque de preço, visibilidade, POD, quantidade de locais ou exemplos de escrita. Em situação inconclusiva, impedir promessa comercial. Validar categoria e curadoria separadamente.
3. Registrar o consumidor e sincronizar antes do primeiro sinal conforme [NUV-18](../../tasks/nuvemshop/NUV-18.md). O adapter entrega o evento tipado. O catálogo controla tags e invalidação de detalhe, grade e resultados afetados. A confirmação de recebimento não prova atualização da página.
4. Medir a meta de um minuto do PRD desde a alteração. Registrar entrega e processamento separadamente. Exercitar entrega normal com consumidor saudável, duplicata, atraso, perda e recuperação. A expiração temporal de segurança não comprova o prazo quando o webhook se perde. Preservar alertas, reconciliação e evidências para NUV-25.
5. Revalidar preços, imagens, slugs, dados estruturados, Open Graph, canonical, sitemap e a origem da curadoria. A Home e as séries editáveis permanecem com `content`. Frete cabe a `shipping`, favoritos a `identity` consumidor e revalidação anterior ao checkout a `cart` após HR-05. Esses consumidores integram seus recursos depois, sem bloquear a construção do catálogo que os antecede.
