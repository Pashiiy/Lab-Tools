# Parental sequence exchange & recombination analysis — design

**Tool:** `sequence-alignment`  
**Status:** Stage 2–4 core implemented; advanced split-align / physical evidence planned  
**Plain-language goal:** Show which parts of a sequencing read look like Parent A vs Parent B, where the switch might have happened, and how uncertain that switch is.

## What this is / is not

| This module reports | This module does **not** claim |
|---------------------|--------------------------------|
| Sequence exchange between parental references | Detection of paranemic crossover (PX) topology |
| Conversion-*compatible* marker patterns | A specific DNA repair pathway |
| Reciprocal-*compatible* product pairs | That two colonies came from one molecular event |
| Uncertainty intervals for switches | Exact physical break position in identical DNA |

A true PX intermediate may leave **no** sequence change. Absence of sequence exchange ≠ absence of PX.

## Plain-language glossary (UI)

| UI label | Technical meaning |
|----------|-------------------|
| Parent A / Parent B | Two related reference sequences (e.g. CEN3 vs GALCEN3) |
| Tell-tale difference / marker | Informative SNP or indel distinguishing parents |
| Where this read came from | Parental-origin painting along a shared axis |
| Possible switch zone | Uncertainty interval between last A-supporting and first B-supporting markers |
| Patch from the other parent | Conversion-compatible tract |
| Matching opposite products | Reciprocal-compatible recombinant pair |

## Algorithms (summary)

1. **Align parents** with existing Gotoh pairwise (or MAFFT when available).  
2. **Build markers** from aligned columns where alleles differ and both are A/C/G/T.  
3. **Align each read** to each parent (existing engine).  
4. **Origin inference:** quality-aware DP segmentation over informative markers (Phred → e = 10^(-Q/10); match 1−e; mismatch e/3). Configurable switch penalty. FASTA uses mismatch score without fabricated Q.  
5. **Uncertainty:** report [last upstream informative, first downstream informative] — never midpoint of identical DNA as a fake precise break.  
6. **Safeguards:** isolated low-Q conflicts do not auto-create many strong switches.

## Nested UI

Main tab: **Parents** (plain language).  
Inner sections: Parents · Differences · Origin map · Swaps & patches · Matching products · Notes.

## Validation

See `docs/sequence-alignment-recombination-validation.md` and `__tests__/recombination.test.mjs`.
