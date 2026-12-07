/**
 * Conteúdos acadêmicos reais (escritos para os testes, não documentos do usuário) usados para
 * validar a renderização matemática: Pré-Cálculo, Cálculo I, Álgebra Linear e Circuitos Elétricos.
 * Cada texto vem no formato que o ChatGPT/Claude produzem para o atlas-ai-v1.
 */

export const PRE_CALCULO = String.raw`## Função quadrática

Toda função $f(x) = ax^2 + bx + c$ com $a \neq 0$ tem raízes dadas pela fórmula de Bhaskara:

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}, \qquad \Delta = b^2 - 4ac
$$

- Se $\Delta > 0$: duas raízes reais distintas.
- Se $\Delta = 0$: uma raiz real dupla, $x = -\frac{b}{2a}$.
- Se $\Delta < 0$: não há raízes reais.

Propriedades de logaritmos: $\log_a(xy) = \log_a x + \log_a y$ e $\log_a x^n = n \log_a x$.

Identidade fundamental: \(\sin^2\theta + \cos^2\theta = 1\), com $\tan\theta = \frac{\sin\theta}{\cos\theta}$.

O ingresso custa R$ 25,00 e a meia-entrada R$ 12,50.`;

export const CALCULO_I = String.raw`### Limites e derivadas

A derivada é definida pelo limite
\[
f'(x) = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}
\]

Limite fundamental: $\lim_{x \to 0} \frac{\sin x}{x} = 1$ e $\lim_{n \to \infty} \left(1 + \frac{1}{n}\right)^n = e$.

Regra da cadeia: $\frac{d}{dx} f(g(x)) = f'(g(x)) \cdot g'(x)$.

Teorema Fundamental do Cálculo:

$$
\int_a^b f(x)\,dx = F(b) - F(a)
$$

Exemplo resolvido: $\int_0^{\pi} \sin x\,dx = \left[-\cos x\right]_0^{\pi} = 2$.

Série geométrica: $\sum_{n=0}^{\infty} r^n = \frac{1}{1-r}$ para $|r| < 1$, e $\prod_{k=1}^{n} k = n!$.`;

export const ALGEBRA_LINEAR = String.raw`### Matrizes e sistemas

Seja $A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$. O determinante é

$$
\det(A) = \begin{vmatrix} 1 & 2 \\ 3 & 4 \end{vmatrix} = 1 \cdot 4 - 2 \cdot 3 = -2
$$

Sistema linear:

$$
\begin{cases}
2x + y = 5 \\
x - y = 1
\end{cases}
\quad \Rightarrow \quad x = 2,\; y = 1
$$

Produto escalar dos vetores $\vec{u} = (1, 2, 3)$ e $\vec{v} = (4, 5, 6)$: $\vec{u} \cdot \vec{v} = 32$.

Matriz identidade: $I_3 = \begin{bmatrix} 1 & 0 & 0 \\ 0 & 1 & 0 \\ 0 & 0 & 1 \end{bmatrix}$ e autovalores satisfazem $\det(A - \lambda I) = 0$.`;

export const CIRCUITOS = String.raw`### Circuitos elétricos

Lei de Ohm: $V = R \cdot I$. Para $R = 220\,\Omega$ e $I = 0{,}5\,\text{A}$, temos $V = 110\,\text{V}$.

Potência dissipada: $P = R I^2 = \frac{V^2}{R}$.

Lei das malhas de Kirchhoff (múltiplas linhas):

$$
\begin{aligned}
\sum_{k} V_k &= 0 \\
V_s - R_1 I - R_2 I &= 0 \\
I &= \frac{V_s}{R_1 + R_2}
\end{aligned}
$$

Impedância de um circuito RLC série: $Z = R + j\left(\omega L - \frac{1}{\omega C}\right)$, com $\omega = 2\pi f$ e $f = 60\,\text{Hz}$.

Constante de tempo do RC: $\tau = RC = 10\,\text{k}\Omega \times 100\,\mu\text{F} = 1\,\text{s}$.`;

export const ALL_SUBJECTS = { PRE_CALCULO, CALCULO_I, ALGEBRA_LINEAR, CIRCUITOS };
