Address: https://docs.quillmoor.example/admin/machine-learning
Title: Machine learning | Quillmoor Photos documentation
Published: none shown (page says "last updated 1 November 2026, for Quillmoor Photos 2.6")

Quillmoor Photos uses machine learning (ML) for face recognition and smart search. ML runs in its own container, quillmoor-ml, and is on by default.

Models
Smart search can use one of two models. Face recognition always uses the same model.

| Model | Used for | Peak RAM (ML container) | Recommended server RAM |
|---|---|---|---|
| small (default) | smart search | about 1.1 GB | 4 GB or more |
| large | smart search, better results | about 5.8 GB | 16 GB or more |
| faces | face recognition | about 0.4 GB | (included in the above) |

Most people should keep the default small model. The large model gives slightly better search results and needs much more memory; we don't recommend it on servers with less than 16 GB.

Settings
- ML_WORKERS (default 1): how many jobs run at once. Each extra worker adds roughly the model's RAM again.
- ML_IDLE_UNLOAD (default 300 seconds): unloads models after this long with nothing to do, freeing their memory.

First scan
The first scan of a large library can take several hours. Memory use is highest during this scan and falls back once it's done.

Turning ML off
You can turn ML off under Administration > Settings > Machine Learning. Face grouping and smart search stop working; everything else carries on.
