# Formulas as papers have them

Written for this test in the manner of papers of different fields, with what their sources have: comments, `\\[2pt]`, labels at the end of rows.

\newcommand{\R}{\mathbb{R}}
\newcommand{\E}[2][]{\mathbb{E}_{#1}\left[ #2 \right]} % with a default
\newcommand{\norm}[1]{\left\lVert #1 \right\rVert}
\DeclareMathOperator*{\minimize}{minimize}
\DeclareMathOperator{\tr}{tr}
\def\bx{\mathbf{x}}

## Learning

1. The loss of a transformer:

\begin{equation}
  \mathcal{L}(\theta) = -\frac{1}{N} \sum_{i=1}^{N} \log p_\theta(y_i \mid \bx_i) \label{eq:loss}
\end{equation}

2. Attention:

\begin{equation}\label{eq:attention}
\mathrm{Attention}(Q, K, V) = \mathrm{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}}\right) V
\end{equation}

3. A gradient step:

\begin{align}
  g_t &= \nabla_\theta f_t(\theta_{t-1}) \label{eq:grad} \\
  m_t &= \beta_1 m_{t-1} + (1 - \beta_1) g_t \label{eq:first} \\
  v_t &= \beta_2 v_{t-1} + (1 - \beta_2) g_t^2 \label{eq:second} \\[2pt]
  \theta_t &= \theta_{t-1} - \alpha \, \hat m_t / (\sqrt{\hat v_t} + \epsilon) \nonumber
\end{align}

4. The evidence bound, by \eqref{eq:loss}:

\begin{align}
\log p(\bx) &= \log \int p(\bx, z) \, dz \notag \\
&\geq \E[q(z \mid \bx)]{\log \frac{p(\bx, z)}{q(z \mid \bx)}} \label{eq:elbo} \\
&= \E{\log p(\bx \mid z)} - D_{\mathrm{KL}}\big(q(z \mid \bx) \,\|\, p(z)\big)
\end{align}

5. Policy gradient:

\begin{equation*}
\nabla_\theta J(\theta) = \E[\tau \sim \pi_\theta]{\sum_{t=0}^{T} \nabla_\theta \log \pi_\theta(a_t \mid s_t) A^\pi(s_t, a_t)}
\end{equation*}

6. Bellman:

\begin{multline}
Q^\pi(s, a) = r(s, a) \\
+ \gamma \sum_{s'} P(s' \mid s, a) \\
\sum_{a'} \pi(a' \mid s') Q^\pi(s', a') \label{eq:bellman}
\end{multline}

7. A contrastive loss:

\begin{gather}
\ell_{i,j} = -\log \frac{\exp(\mathrm{sim}(z_i, z_j)/\tau)}{\sum_{k=1}^{2N} \mathbb{1}_{[k \neq i]} \exp(\mathrm{sim}(z_i, z_k)/\tau)} \label{ntxent} \\
\mathrm{sim}(u, v) = u^\top v / \norm{u} \norm{v}
\end{gather}

8. A diffusion:

\begin{subequations}\label{eq:diffusion}
\begin{align}
q(x_t \mid x_{t-1}) &= \mathcal{N}\!\left(x_t; \sqrt{1-\beta_t}\, x_{t-1}, \beta_t \mathbf{I}\right) \label{eq:forward} \\
p_\theta(x_{t-1} \mid x_t) &= \mathcal{N}\!\left(x_{t-1}; \mu_\theta(x_t, t), \Sigma_\theta(x_t, t)\right) \label{eq:backward}
\end{align}
\end{subequations}

9. Regression: \( y = X \beta + \varepsilon \) with \( \varepsilon \sim \mathcal{N}(0, \sigma^2 I) \), so

\[
  \hat\beta = (X^\top X)^{-1} X^\top y
\]

10. A program:

\begin{equation}
\begin{aligned}
\minimize_{w \in \R^d, \, b} \quad & \frac{1}{2} \norm{w}^2 + C \sum_{i} \xi_i \\
\text{subject to} \quad & y_i (w^\top \bx_i + b) \ge 1 - \xi_i, \quad \xi_i \ge 0
\end{aligned}
\label{eq:svm}
\end{equation}

## Physics

11. Maxwell:

\begin{align}
  \nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0}, & \nabla \cdot \mathbf{B} &= 0, \\
  \nabla \times \mathbf{E} &= -\frac{\partial \mathbf{B}}{\partial t}, & \nabla \times \mathbf{B} &= \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}
\end{align}

12. In the old way:

\begin{eqnarray}
S &=& \int d^4x \, \sqrt{-g} \left( \frac{R}{16 \pi G} + \mathcal{L}_m \right) \label{eq:action} \\
G_{\mu\nu} &=& 8 \pi G \, T_{\mu\nu}
\end{eqnarray}

13. Quantum:

\begin{equation}
i \hbar \frac{\partial}{\partial t} \lvert \psi(t) \rangle = \hat H \lvert \psi(t) \rangle \tag{TDSE}\label{tdse}
\end{equation}

14. The Lagrangian:

\begin{equation}
\begin{split}
\mathcal{L}_{\mathrm{QED}} = {}& \bar\psi (i \gamma^\mu D_\mu - m) \psi \\
& - \frac{1}{4} F_{\mu\nu} F^{\mu\nu}
\end{split}
\end{equation}

15. Statistics:

\begin{alignat}{2}
Z &= \sum_{\{\sigma\}} e^{-\beta H(\sigma)}, &\qquad F &= -k_B T \ln Z, \\
\langle E \rangle &= -\frac{\partial \ln Z}{\partial \beta}, & C_V &= \frac{\partial \langle E \rangle}{\partial T} \label{eq:heat}
\end{alignat}

16. Navier and Stokes:

\begin{flalign}
\rho \left( \frac{\partial \mathbf{u}}{\partial t} + \mathbf{u} \cdot \nabla \mathbf{u} \right) &= -\nabla p + \mu \nabla^2 \mathbf{u} + \mathbf{f} &
\end{flalign}

17. Fields:

\begin{equation} \label{eq:commutator}
  \left[ \hat a_{\mathbf{k}}, \hat a^\dagger_{\mathbf{k}'} \right] = (2\pi)^3 \delta^{(3)}(\mathbf{k} - \mathbf{k}')
\end{equation}

18. A path:

\[ K(x_b, t_b; x_a, t_a) = \int \mathcal{D}[x(t)] \, \exp\!\left( \frac{i}{\hbar} S[x(t)] \right) \]

19. Optics, a comment in it:

\begin{align}
  n_1 \sin\theta_1 &= n_2 \sin\theta_2 % Snell; \\ is not a row here
  \label{eq:snell} \\
  R_s &= \left| \frac{n_1 \cos\theta_i - n_2 \cos\theta_t}{n_1 \cos\theta_i + n_2 \cos\theta_t} \right|^2 % 100\% at grazing
\end{align}

20. Relativity:

\begin{equation*}
ds^2 = -\left(1 - \frac{2GM}{c^2 r}\right) c^2 dt^2 + \left(1 - \frac{2GM}{c^2 r}\right)^{-1} dr^2 + r^2 d\Omega^2
\end{equation*}

## Mathematics

21. Cauchy:

\begin{equation}
f^{(n)}(a) = \frac{n!}{2 \pi i} \oint_\gamma \frac{f(z)}{(z - a)^{n+1}} \, dz .
\end{equation}

22. Cases:

\begin{equation}
|x| = \begin{cases}
  x, & \text{if } x \ge 0, \\
  -x, & \text{otherwise.}
\end{cases} \label{eq:abs}
\end{equation}

23. A chain with reasons:

\begin{align*}
\norm{x + y}^2 &= \langle x + y, x + y \rangle \\
&= \norm{x}^2 + 2 \operatorname{Re} \langle x, y \rangle + \norm{y}^2 \\
&\le \norm{x}^2 + 2 \norm{x} \norm{y} + \norm{y}^2 && \text{by Cauchy--Schwarz} \\
&= (\norm{x} + \norm{y})^2. \tag*{$\blacksquare$}
\end{align*}

24. A matrix:

\begin{equation}
A = \begin{pmatrix}
a_{11} & a_{12} & \cdots & a_{1n} \\
\vdots & \vdots & \ddots & \vdots \\
a_{m1} & a_{m2} & \cdots & a_{mn}
\end{pmatrix}, \qquad \tr(A) = \sum_i a_{ii}
\end{equation}

25. Words between:

\begin{align}
a &= b + c, \label{eq:between} \\
\intertext{and therefore, as before,}
d &= e - f.
\end{align}

26. Under and over:

\begin{equation}
\sum_{\substack{0 \le i \le m \\ 0 < j < n}} P(i, j) \overset{\eqref{eq:abs}}{=} \underbrace{x + \cdots + x}_{n \text{ times}}
\end{equation}

27. Zeta:

\[
\zeta(s) = \sum_{n=1}^{\infty} \frac{1}{n^s} = \prod_{p \text{ prime}} \frac{1}{1 - p^{-s}}, \qquad \Re(s) > 1 \label{eq:zeta}
\]

28. Fourier:

$$
\hat f(\xi) = \int_{-\infty}^{\infty} f(x) \, e^{-2 \pi i x \xi} \, dx
$$ {#eq:fourier}

29. A sequence:

\begin{equation*}
0 \longrightarrow A \xrightarrow{\;f\;} B \xrightarrow{\;g\;} C \longrightarrow 0
\end{equation*}

30. Stokes:

\begin{equation}
\int_{\partial \Omega} \omega = \int_\Omega d\omega
\end{equation} for every form $\omega$ with compact support.

## Statistics, economics

31. Bayes:

\begin{equation}
  p(\theta \mid \mathcal{D}) = \frac{p(\mathcal{D} \mid \theta) \, p(\theta)}{\int p(\mathcal{D} \mid \theta') \, p(\theta') \, d\theta'} \propto p(\mathcal{D} \mid \theta) \, p(\theta)
\end{equation}

32. A regression with effects:

\begin{equation}
\ln(\mathrm{wage}_{it}) = \alpha_i + \lambda_t + \rho \, D_{it} + X_{it}' \beta + \varepsilon_{it}
\label{eq:did}
\end{equation}

33. A consumer:

\begin{subequations}
\label{eq:consumer}
\begin{align}
\max_{c, \ell} \quad & u(c, \ell) \label{eq:utility} \\
\text{s.t.} \quad & p c \le w (T - \ell) + y \label{eq:budget}
\end{align}
where $p$ is the price, and
\begin{equation}
\frac{u_\ell}{u_c} = \frac{w}{p}. \label{eq:mrs}
\end{equation}
\end{subequations}

34. Black and Scholes:

\begin{align}
C(S, t) &= N(d_1) S - N(d_2) K e^{-r(T - t)}, \\
d_{1,2} &= \frac{1}{\sigma \sqrt{T - t}} \left[ \ln \frac{S}{K} + \left( r \pm \frac{\sigma^2}{2} \right) (T - t) \right].
\end{align}

35. A test:

\[ t = \frac{\bar X_1 - \bar X_2}{\sqrt{ s_1^2 / n_1 + s_2^2 / n_2 }} \]

36. A mixed model:

\begin{equation}
\mathbf{y} = \mathbf{X} \boldsymbol\beta + \mathbf{Z} \mathbf{u} + \boldsymbol\varepsilon,
\qquad
\begin{bmatrix} \mathbf{u} \\ \boldsymbol\varepsilon \end{bmatrix}
\sim \mathcal{N}\left( \mathbf{0}, \begin{bmatrix} \mathbf{G} & \mathbf{0} \\ \mathbf{0} & \mathbf{R} \end{bmatrix} \right)
\end{equation}

37. Hazard:

\begin{gather*}
\lambda(t \mid X) = \lambda_0(t) \exp(\beta^\top X) \\
S(t) = \exp\left( -\int_0^t \lambda(s) \, ds \right)
\end{gather*}

38. Concentration:

\begin{equation}
\Pr\left( \left| \frac{1}{n} \sum_{i=1}^n X_i - \mu \right| \ge t \right) \le 2 \exp\left( -\frac{2 n t^2}{(b - a)^2} \right) \label{hoeffding}
\end{equation}

39. An estimate with 95\% of the mass:

\begin{equation}
\hat p \pm 1.96 \sqrt{\hat p (1 - \hat p) / n} \quad \text{(95\% interval)}
\end{equation}

40. A game:

\begin{align}
u_i(s_i^*, s_{-i}^*) &\ge u_i(s_i, s_{-i}^*) \qquad \forall s_i \in S_i, \; \forall i \in N \tag{NE} \label{eq:nash}
\end{align}

## Chemistry, biology, engineering

41. Michaelis and Menten:

\begin{equation}
v = \frac{V_{\max} [S]}{K_M + [S]} \label{eq:mm}
\end{equation}

42. Rates:

\begin{align}
\frac{d[A]}{dt} &= -k_1 [A] + k_{-1} [B] \\
\frac{d[B]}{dt} &= \phantom{-} k_1 [A] - (k_{-1} + k_2) [B] \\
\end{align}

43. An epidemic:

\begin{subequations}
\begin{align}
\dot S &= -\beta S I / N, \\
\dot I &= \beta S I / N - \gamma I, \label{eq:infected} \\
\dot R &= \gamma I.
\end{align}
\end{subequations}

44. Nernst:

\[
E = E^\circ - \frac{RT}{zF} \ln Q
\]

45. Arrhenius, indented as in the source:

    \begin{equation}
        k = A \exp\left( -\frac{E_a}{RT} \right)
        \label{eq:arrhenius}
    \end{equation}

46. A filter:

\begin{align}
\hat x_{k|k-1} &= F_k \hat x_{k-1|k-1} + B_k u_k \\
P_{k|k-1} &= F_k P_{k-1|k-1} F_k^\top + Q_k \\
K_k &= P_{k|k-1} H_k^\top \left( H_k P_{k|k-1} H_k^\top + R_k \right)^{-1} \label{eq:gain}
\end{align}

47. Control:

\begin{equation}
u(t) = K_p e(t) + K_i \int_0^t e(\tau) \, d\tau + K_d \frac{de(t)}{dt}
\end{equation}

48. A beam:

\begin{equation}
EI \frac{\partial^4 w}{\partial x^4} + \rho A \frac{\partial^2 w}{\partial t^2} = q(x, t)
\end{equation}

49. A channel:

\begin{equation}
C = B \log_2 \left( 1 + \frac{S}{N} \right) \quad [\text{bit}/\text{s}]
\end{equation}

50. A transform:

\begin{align*}
X(z) &= \sum_{n=-\infty}^{\infty} x[n] z^{-n} &
X_k &= \sum_{n=0}^{N-1} x_n \, e^{-\frac{i 2\pi}{N} k n}
\end{align*}

## Computer science

51. A recurrence:

\begin{equation}
T(n) = \begin{cases} \Theta(1) & n = 1 \\ 2 T(n/2) + \Theta(n) & n > 1 \end{cases} \;\Rightarrow\; T(n) = \Theta(n \log n)
\end{equation}

52. In a list:

- Softmax and its slope:

  \begin{align}
  p_i &= \frac{e^{z_i}}{\sum_j e^{z_j}} \label{eq:softmax} \\
  \frac{\partial p_i}{\partial z_j} &= p_i (\delta_{ij} - p_j)
  \end{align}

53. In a quote:

> \begin{equation}
> H(X) = -\sum_x p(x) \log_2 p(x) \label{eq:entropy}
> \end{equation}

54. Convolution, an empty line in it:

\begin{equation}
(f * g)[n] = \sum_{m=-\infty}^{\infty} f[m] \, g[n - m]

\end{equation}

55. Dice:

\begin{equation*} \mathrm{Dice} = \frac{2 |A \cap B|}{|A| + |B|} \end{equation*}

56. Two lines without an environment, in dollars:

$$\begin{align} F_1 &= 2 \cdot \frac{P \cdot R}{P + R} \label{eq:f1} \\ P &= \frac{TP}{TP + FP} \end{align}$$

57. Long:

\begin{multline*}
(a + b)^4 = a^4 + 4 a^3 b \\
+ 6 a^2 b^2 + 4 a b^3 + b^4
\end{multline*}

58. Logic:

\begin{gather}
\forall \epsilon > 0 \; \exists \delta > 0 : |x - a| < \delta \implies |f(x) - f(a)| < \epsilon \\
\neg (p \land q) \iff \neg p \lor \neg q
\end{gather}

59. A graph:

\begin{equation}
H^{(l+1)} = \sigma\!\left( \tilde D^{-\frac12} \tilde A \tilde D^{-\frac12} H^{(l)} W^{(l)} \right) \label{eq:gcn}
\end{equation}

60. An indicator, and a set:

\begin{equation}
\mathds{1}_{A}(x) + \mathbbm{1}\{ x \notin A \} = 1, \qquad A = \{ x \in \R^n : \norm{x}_\infty \le 1 \}
\end{equation}

See \eqref{eq:loss}, \ref{eq:second}, @eq:elbo, \eqref{ntxent}, \eqref{eq:diffusion}, \eqref{eq:backward}, \eqref{tdse}, @eq:heat, \eqref{eq:fourier}, [@eq:budget], \eqref{hoeffding}, \eqref{eq:nash}, \eqref{eq:infected}, @eq:arrhenius, \eqref{eq:softmax}, @eq:entropy, \eqref{eq:f1}, \eqref{eq:zeta} and \eqref{eq:gcn}.
