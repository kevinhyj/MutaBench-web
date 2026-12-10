# MutaBench website

Interactive portal for MutaBench leaderboards, Task &amp; Prompt Explorer, quickstart guides, and evaluation protocols.

[GitHub benchmark repository](https://github.com/kevinhyj/MutaBench) · [Website &amp; leaderboard](https://kevinhyj.github.io/MutaBench-web/) · [Dataset on Hugging Face](https://huggingface.co/datasets/yanjiehuang/MutaBench) · [Submit a model](https://github.com/kevinhyj/MutaBench/blob/main/CONTRIBUTING.md) · [Contribute a dataset](https://github.com/kevinhyj/MutaBench-web/blob/main/CONTRIBUTING.md) · [Paper (arXiv)](https://arxiv.org/abs/2612.07874)

[![MutaBench website showing datasets, results and evaluation methods](assets/web/homepage.png)](assets/web/homepage.png)

## Syncing leaderboard data

Leaderboard scores and 95% bootstrap confidence intervals are synced from audited paper `figure_packets` and metrics in `../MutaBench/paper/results/`:

```sh
python3 scripts/sync_leaderboards.py
python3 scripts/sync_leaderboards.py --verify
```

## Interactive preview

Run this command from the repository root and open [the local website](http://127.0.0.1:8000/):

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

## Citation

Huang, Y. et al. General-purpose language models predict variant effects across molecular systems. arXiv:2612.07874 (2026). [DOI](https://doi.org/10.48550/arXiv.2612.07874)

```bibtex
@misc{huang2026generalpurposelanguagemodelspredict,
  title = {General-purpose language models predict variant effects across molecular systems},
  author = {Yanjie Huang and Mengyan Chen and Yunpeng Xia and Antonia Panescu and
            Yueyang Tang and Junxi Wang and Yi Zhu and Xi Chen and
            Xuefeng Liu and Li Erran Li and Shuangjia Zheng and Rex Ying},
  year = {2026},
  eprint = {2612.07874},
  archivePrefix = {arXiv},
  primaryClass = {cs.AI},
  doi = {10.48550/arXiv.2612.07874},
  url = {https://arxiv.org/abs/2612.07874}
}
```
