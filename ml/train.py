"""Trains a model on ml/data/train.jsonl with Adaption and downloads the best checkpoint.

ADAPTION_API_KEY=... python ml/train.py google/gemma-3-4b-pt [--epochs 4] [--dataset <id>]
"""

import argparse
from pathlib import Path

from adaption import Adaption

args = argparse.ArgumentParser()
args.add_argument("model")
args.add_argument("--iterations", type=int, default=1)
args.add_argument("--epochs", type=int, default=4)
args.add_argument("--learning-rate", type=float, default=2e-4)
args.add_argument("--dataset", help="train on an earlier upload instead of uploading again")
args = args.parse_args()

data = Path(__file__).parent / "data"
client = Adaption()

dataset_id = args.dataset
if dataset_id is None:
    dataset_id = client.datasets.upload_file(
        data / "train.jsonl",
        name="ask-twice-train",
        processing_mode="raw",
        column_mapping={"prompt": "prompt", "completion": "completion"},
    ).dataset_id
    client.datasets.wait_for_completion(dataset_id)
print("dataset", dataset_id)

# Left to itself, Adaption trains for one epoch at 1e-5. Rows this short are packed together, so that
# was 21 steps, and the model hardly changed.
run = client.autoscientist.create(
    dataset_id=dataset_id,
    model=args.model,
    hyperparams={
        "training_type": "lora",
        "lora_r": 32,
        "lora_alpha": 64,
        "n_epochs": args.epochs,
        "learning_rate": args.learning_rate,
        "train_on_inputs": False,
    },
    max_iterations=args.iterations,
)
print("run", run.id)
run = client.autoscientist.wait_for_completion(run.id)
if not run.download_available:
    raise SystemExit(f"{run.status}: {run.error}")

print(f"best win rate {run.best_win_rate} after {run.iterations_completed} iterations")
# The docs say .tgz, but it is compressed with zstd.
checkpoint = data / f"{args.model.split('/')[-1]}-{run.id}.tar.zst"
with client.autoscientist.with_streaming_response.download(run.id) as response:
    response.stream_to_file(checkpoint)
print(checkpoint)
