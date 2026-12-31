---
title: Learning when to speak
author:
  - Ada Example
  - Bo Example
abstract: A team of agents that has to say *little*, at most $B$ messages per step.
---

# Learning when to speak

## What others did

Early work let every agent broadcast its state at each step [@key01]. Learned gates cut this down [@key02; @key03, p. 4]. @key04 [pp. 4-6] show that silence itself tells something, "which a fixed budget throws away". See [see @key05, chap. 2; @key06] and [-@key07]; one is lost [@nowhere].

Many more: [@key08; @key09; @key10; @key11; @key12; @key13; @key14; @key15; @key16; @key17; @key18; @key19; @key20; @key21; @key22; @key23; @key24; @key25; @key26; @key27; @key28; @key29; @key30].

## The limit

The team looks for the policy with the best return that keeps to $B$ messages per step:

$$
\max_{\theta} J(\theta) \quad \text{so that} \quad \sum_{i=1}^{n} m_i \le B
$$ {#eq:limit}

In @eq:limit, $m_i$ is 1 when agent $i$ speaks; [@eq:limit] and @eq:rows say the same, @eq:none is gone.

$$\begin{align} a &= b + c \\ d &= e \end{align}$$ {#eq:rows}

$$
\begin{aligned}
x_α &≤ \R^n \\

y &∈ \argmax_z \bm{z} \coloneqq \mathscr{F}
\end{aligned}
$$

Rows without an environment $$ a \\ b $$

$$ a \\ b $$

Inline: $\frac{a}{b}$, $\text{if } x < 5\,%$, $\cancel{x}$, $\hat{β}_1$, $$\sum_i x_i$$ in a line.

\begin{equation}
  E = m c^2 % as it was written
\end{equation}

## What we see

With 8 messages per step our team solves [[run:20261227-091500-000-4711|72.4]] % of its episodes. [[Ablation plan]] says which runs are missing.[^1] ~~Old text [@key01] with $x$~~ and ==marked *text*==.

| Method | Messages per step | Success, % | Formula |
| :----- | :---------------: | ---------: | ------- |
| Broadcast | 64 | 71.9[^2] | $\|x\|$ |
| [Gate] | 12 | 71.2 | `a_b \| c` |
| *Budget*, ours | 8 | **72.4** | α → β |

| Setting | What we think of it | More of it |
| --- | --- | --- |
| Dropout 0.1 | It costs nothing, and we would keep it for all the runs that are still to come this year. | A long word: Donaudampfschifffahrtsgesellschaft, and [a link](https://example.org/a_b%20c#d) |
| Dropout 0.4 | The team falls back to acting alone.<br>Nobody should use it. | - |

![Success by the budget, in %](plot.png)

![](plot.png)

![From the web](https://example.org/a.png) ![A drawing](drawing.svg) ![Gone](gone.png)

- Why the budget is per step
    - and not per *episode*
        - with a third level
            - a fourth
                - a fifth
                    - and a sixth
- [ ] To do: 100 % of #3 & {more}
- [x] Done [^1]
- [Bracket] at the start

7. Seven
8. Eight

   ```python
   def keep(worth, budget=8):
   	return sorted(worth)[:budget]  # 100 % {done}
   ```

> A quote with *emphasis* and a backslash \ in C:\Users\me
>
> > with one inside

```mermaid
flowchart LR
  A[50 % {x}] --> B
```

- in a list, one that cannot be drawn

  ```mermaid
  bad --> \x{
  ```

- and one that can[^4]

  ```mermaid
  flowchart LR
    甲 --> 乙
  ```

Signs: # $5 % & _ { } ~ ^ \\ < > | " ' ` -- --- … “q” ‘q’ é ñ ł ß × ± ° µ ≤ ≈ ∞ ² ₃ ✓ ✗.
A hard break  
[here] and a url https://example.org/x_y?z=1&b=2#c, <https://example.org> or www.example.org.

#### A small heading with `code_x`, $x^2$ and a note[^3]

\textsc{Raw latex} goes through, \unfinished{stays text. H~2~O and <b>bold</b> HTML.

---

The end.

[^1]: Its text, with [@key03] and $x$.
[^2]: In a table.
[^4]: Also here:

    ```mermaid
    flowchart LR
    ```

[^3]: In a heading:

    - with a list

    ```
    and code { % }
    ```
[^4]: Nobody needs this.
