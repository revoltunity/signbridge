
import argparse
import base64
import json
import sys
from pathlib import Path

import joblib
import numpy as np

MODEL_DEFAULT = (
    r"C:\AL KAUTSAR\DATA YAZID\HASIL_AUDIT"
    r"\EKSPERIMEN_NORMALISASI_V1\model_KOORDINAT_GABUNGAN.joblib"
)

OUTPUT_DEFAULT = r"web\public\models\hand_extratrees.json"


def encode_array(values, dtype):
    array = np.asarray(
        values,
        dtype=np.dtype(dtype).newbyteorder("<")
    )
    return base64.b64encode(array.tobytes()).decode("ascii")


def export_model(model_path, output_path):
    if not model_path.is_file():
        raise FileNotFoundError(
            f"Model tidak ditemukan: {model_path}"
        )

    print("Memuat model...")
    artifact = joblib.load(model_path)

    required = {
        "model", "medians", "feature_columns", "classes"
    }

    if not isinstance(artifact, dict):
        raise TypeError("Format artifact model tidak sesuai.")

    missing = required - set(artifact)
    if missing:
        raise KeyError(f"Data tidak ditemukan: {missing}")

    forest = artifact["model"]
    columns = [str(x) for x in artifact["feature_columns"]]
    classes = [str(x) for x in artifact["classes"]]

    if forest.n_features_in_ != 252:
        raise ValueError("Jumlah fitur model bukan 252.")

    if len(columns) != 252:
        raise ValueError("Jumlah kolom fitur bukan 252.")

    if len(classes) != 25:
        raise ValueError("Jumlah kelas bukan 25.")

    if len(forest.estimators_) != 400:
        raise ValueError("Jumlah pohon bukan 400.")

    # Median harus mengikuti urutan fitur training.
    median_source = artifact["medians"]

    if hasattr(median_source, "reindex"):
        median_source = median_source.reindex(columns)

    medians = np.asarray(
        median_source, dtype=np.float64
    ).reshape(-1)

    if len(medians) != 252:
        raise ValueError("Jumlah median bukan 252.")

    medians = np.where(np.isfinite(medians), medians, 0.0)

    trees = []
    total_nodes = 0

    for index, estimator in enumerate(forest.estimators_, 1):
        tree = estimator.tree_

        left = np.asarray(tree.children_left, dtype=np.int32)
        right = np.asarray(tree.children_right, dtype=np.int32)
        feature = np.asarray(tree.feature, dtype=np.int32)
        threshold = np.asarray(tree.threshold, dtype=np.float64)

        values = np.asarray(tree.value)

        if values.ndim == 3:
            values = values[:, 0, :]

        if values.shape[1] != 25:
            raise ValueError(
                f"Jumlah kelas pohon ke-{index} tidak sesuai."
            )

        offsets = np.zeros(
            tree.node_count + 1, dtype=np.uint32
        )

        leaf_classes = []
        leaf_probs = []

        for node in range(tree.node_count):
            offsets[node] = len(leaf_classes)

            is_leaf = left[node] == -1 and right[node] == -1

            if is_leaf:
                counts = np.asarray(
                    values[node], dtype=np.float64
                )

                total = counts.sum()

                if total > 0:
                    probabilities = counts / total

                    for class_index in np.flatnonzero(
                        probabilities > 0
                    ):
                        leaf_classes.append(int(class_index))
                        leaf_probs.append(
                            float(probabilities[class_index])
                        )

            offsets[node + 1] = len(leaf_classes)

        trees.append({
            "nodes": int(tree.node_count),
            "left": encode_array(left, "i4"),
            "right": encode_array(right, "i4"),
            "feature": encode_array(feature, "i4"),
            "threshold": encode_array(threshold, "f8"),
            "leafOffsets": encode_array(offsets, "u4"),
            "leafClasses": encode_array(leaf_classes, "u1"),
            "leafProbs": encode_array(leaf_probs, "f4"),
        })

        total_nodes += tree.node_count

        if index % 50 == 0 or index == 400:
            print(f"Pohon: {index}/400")

    result = {
        "format": "signbridge-extratrees-v1",
        "nFeatures": 252,
        "nClasses": 25,
        "nTrees": 400,
        "classes": classes,
        "featureColumns": columns,
        "medians": medians.tolist(),
        "normalization": artifact.get(
            "normalization", "KOORDINAT_GABUNGAN"
        ),
        "trainingAccuracy": artifact.get("accuracy"),
        "trees": trees,
    }

    output_path.parent.mkdir(
        parents=True, exist_ok=True
    )

    temporary = output_path.with_suffix(".json.tmp")

    with temporary.open(
        "w", encoding="utf-8", newline="\n"
    ) as file:
        json.dump(
            result,
            file,
            ensure_ascii=False,
            separators=(",", ":")
        )

    temporary.replace(output_path)

    print("\nEKSPOR BERHASIL")
    print(f"Lokasi: {output_path.resolve()}")
    print(
        f"Ukuran: {output_path.stat().st_size / 1048576:.2f} MB"
    )
    print(f"Jumlah pohon: {len(trees)}")
    print(f"Jumlah node: {total_nodes:,}")
    print("Jumlah fitur: 252")
    print("Jumlah kelas: 25")


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--model", default=MODEL_DEFAULT
    )

    parser.add_argument(
        "--output", default=OUTPUT_DEFAULT
    )

    args = parser.parse_args()

    try:
        export_model(
            Path(args.model),
            Path(args.output)
        )
    except Exception as error:
        print(f"\nEKSPOR GAGAL: {error}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
