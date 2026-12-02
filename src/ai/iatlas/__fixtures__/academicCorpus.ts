/**
 * Acervo acadêmico SINTÉTICO para testes da IATLAS (0.5.2.5).
 * Escrito para os testes — não contém documentos do usuário. As anotações estão no formato que o
 * editor visual (TipTap) grava: HTML com títulos, listas, tabelas e fórmulas em `data-latex`.
 */
import type { Content, Course, Subject, Unit } from "@/types/models";

const T = "2026-12-02T00:00:00Z";

export const courses: Course[] = [
  { id: "c1", name: "Ensino Médio", createdAt: T, updatedAt: T } as unknown as Course,
];

export const subjects: Subject[] = [
  { id: "quim", courseId: "c1", name: "Química", status: "active", createdAt: T, updatedAt: T },
  { id: "port", courseId: "c1", name: "Português", status: "active", createdAt: T, updatedAt: T },
  { id: "mat", courseId: "c1", name: "Matemática", status: "active", createdAt: T, updatedAt: T },
];

export const units: Unit[] = [
  { id: "u-lig", subjectId: "quim", name: "Ligações químicas", position: 1, createdAt: T, updatedAt: T },
  { id: "u-pont", subjectId: "port", name: "Pontuação", position: 1, createdAt: T, updatedAt: T },
  { id: "u-sint", subjectId: "port", name: "Sintaxe", position: 2, createdAt: T, updatedAt: T },
  { id: "u-ga", subjectId: "mat", name: "Geometria analítica", position: 1, createdAt: T, updatedAt: T },
  { id: "u-fun", subjectId: "mat", name: "Funções", position: 2, createdAt: T, updatedAt: T },
];

function content(
  id: string,
  subjectId: string,
  unitId: string,
  title: string,
  notesMd: string,
  extra: Partial<Content> = {},
): Content {
  return {
    id,
    subjectId,
    unitId,
    title,
    difficulty: 3,
    priority: 3,
    mastery: "studying",
    notesMd,
    createdAt: T,
    updatedAt: T,
    ...extra,
  };
}

export const contents: Content[] = [
  content(
    "q-eletro",
    "quim",
    "u-lig",
    "Eletronegatividade",
    [
      "<h2>Eletronegatividade</h2>",
      "<p>A <strong>eletronegatividade</strong> é a capacidade de um átomo de atrair os elétrons compartilhados em uma ligação química.</p>",
      "<p>Na tabela periódica, a eletronegatividade aumenta da esquerda para a direita nos períodos e de baixo para cima nos grupos. O flúor é o elemento mais eletronegativo.</p>",
      "<p>Por exemplo, na molécula de água (H<sub>2</sub>O), o oxigênio é mais eletronegativo que o hidrogênio. Por isso, atrai os elétrons compartilhados com maior intensidade.</p>",
      "<p>A diferença de eletronegatividade entre os átomos determina a polaridade da ligação.</p>",
    ].join(""),
  ),
  content(
    "q-polar",
    "quim",
    "u-lig",
    "Polaridade",
    [
      "<h2>Polaridade das ligações</h2>",
      "<p>Uma ligação é polar quando há diferença de eletronegatividade entre os átomos; é apolar quando os átomos têm a mesma eletronegatividade.</p>",
      "<h2>Polaridade das moléculas</h2>",
      "<p>A polaridade de uma molécula depende da polaridade das ligações e da geometria molecular. O CO<sub>2</sub> tem ligações polares, mas é uma molécula apolar porque sua geometria linear cancela os vetores do momento dipolar.</p>",
    ].join(""),
  ),
  content(
    "q-geo",
    "quim",
    "u-lig",
    "Geometria molecular",
    [
      "<p>A geometria molecular descreve o arranjo espacial dos átomos em uma molécula.</p>",
      "<ul><li><p>Linear: CO2, ângulo de 180°.</p></li><li><p>Angular: H2O, ângulo de aproximadamente 104,5°.</p></li><li><p>Trigonal plana: BF3.</p></li><li><p>Tetraédrica: CH4.</p></li></ul>",
      "<p>A teoria VSEPR explica a geometria pela repulsão entre os pares de elétrons da camada de valência.</p>",
    ].join(""),
  ),
  content(
    "p-virgula",
    "port",
    "u-pont",
    "Uso da vírgula",
    [
      "<h2>Uso da vírgula</h2>",
      "<p>A vírgula separa termos de mesma função sintática, isola o vocativo e o aposto e marca a inversão de termos.</p>",
      "<p>Por exemplo: “João, venha aqui.” Nesse caso, a vírgula isola o vocativo.</p>",
      "<p>Não se usa vírgula entre o sujeito e o verbo. Explique sempre o motivo da pausa: um pouco de atenção às moléculas da frase — seus termos — evita erros.</p>",
    ].join(""),
  ),
  content(
    "p-oracoes",
    "port",
    "u-sint",
    "Orações subordinadas",
    [
      "<p>As orações subordinadas dependem sintaticamente de uma oração principal.</p>",
      "<p>Elas se classificam em substantivas, adjetivas e adverbiais.</p>",
      "<p>Exemplo: “Espero que você venha.” A oração “que você venha” é subordinada substantiva objetiva direta.</p>",
    ].join(""),
  ),
  content(
    "p-conectivos",
    "port",
    "u-sint",
    "Conectivos",
    "<p>Os conectivos ligam orações e estabelecem relações de sentido, como causa, concessão e conclusão. Um pouco de prática ajuda a escolher o conectivo certo.</p>",
  ),
  content(
    "p-funcoes",
    "port",
    "u-sint",
    "Funções sintáticas",
    "<p>A função sintática é o papel que um termo exerce na oração: sujeito, predicado, objeto direto, adjunto e vocativo.</p>",
  ),
  content(
    "m-dist",
    "mat",
    "u-ga",
    "Distância entre dois pontos",
    [
      "<p>A geometria analítica estuda figuras geométricas por meio de coordenadas no plano cartesiano.</p>",
      '<p>A distância entre dois pontos é dada por <span data-type="inline-math" data-latex="d = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}"></span>.</p>',
      "<table><tbody><tr><th><p>Ponto</p></th><th><p>Coordenadas</p></th></tr><tr><td><p>A</p></td><td><p>(1, 2)</p></td></tr><tr><td><p>B</p></td><td><p>(4, 6)</p></td></tr></tbody></table>",
    ].join(""),
  ),
  content(
    "m-afim",
    "mat",
    "u-fun",
    "Função afim",
    "<p>A função afim é uma função do tipo f(x) = ax + b, em que a e b são números reais e a ≠ 0. Seu gráfico é uma reta.</p>",
  ),
];

/** Trechos de PDF processado (inclui conteúdo hostil para testar a sanitização). */
export const documentSegments = [
  {
    id: "seg-1",
    libraryItemId: "lib-q",
    pageNumber: 42,
    content:
      "Escala de Pauling. A eletronegatividade do flúor é 4,0, a maior da tabela. <script>alert('x')</script> Elementos com grande diferença de eletronegatividade tendem a formar ligações iônicas.",
    subjectId: "quim",
    documentTitle: "Apostila de Química",
  },
  {
    id: "seg-2",
    libraryItemId: "lib-q",
    pageNumber: 3,
    content: "Sumário. Capítulo 1 — Introdução. <h2>Moléculas do cotidiano</h2> Página em branco.",
    subjectId: "quim",
    documentTitle: "Apostila de Química",
  },
];
