# MutaBench website

Explore datasets, model comparisons and evaluation methods for molecular prediction.

[GitHub benchmark repository](https://github.com/kevinhyj/MutaBench) · [Website & leaderboard](https://kevinhyj.github.io/MutaBench-web/) · [Dataset on Hugging Face](https://huggingface.co/datasets/yanjiehuang/MutaBench) · [Contribute a dataset](https://github.com/kevinhyj/MutaBench-web/blob/main/CONTRIBUTING.md)
[Paper (arXiv)](https://arxiv.org/abs/2612.07874)

[![MutaBench website showing datasets, results and evaluation methods](assets/web/homepage.png)](assets/web/homepage.png)

## Interactive preview

Run this command from the repository root and open [the local website](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

In Results, choose an evaluation setting, task and condition to see the matching chart and score table.

## Citation

If you use MutaBench in your research, please cite the preprint.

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
