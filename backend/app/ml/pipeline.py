import json
from pathlib import Path
import random
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    confusion_matrix, precision_score, recall_score, f1_score, accuracy_score, brier_score_loss
)

from backend.app.ml.anomaly_detector import anomaly_detector
from backend.app.ml.severity_predictor import severity_predictor
from backend.app.ml.deployment_risk import deployment_risk_estimator
from backend.app.core.database import SessionLocal
from backend.app.models.evaluation import EvaluationRun

REPORT_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "models" / "eval_report.json"

def generate_synthetic_ml_data(seed: int = 42):
    """
    Generate synthetic operational datasets with realistic label noise (5%) and
    overlapping distributions so metrics reflect honest, non-trivial generalization.
    NOTE: Explicitly labelled synthetic data — not production telemetry.
    """
    random.seed(seed)
    np.random.seed(seed)
    n_samples = 1200

    # 1. Telemetry dataset with overlapping borderline regions & 4% label noise
    telemetry_data = []
    for _ in range(n_samples):
        is_anomaly = random.random() < 0.14
        if is_anomaly:
            row = {
                "error_rate": float(np.clip(np.random.normal(9.5, 5.0), 0.3, 30.0)),
                "latency_p95": float(np.clip(np.random.normal(1300.0, 650.0), 120.0, 4000.0)),
                "latency_p99": float(np.clip(np.random.normal(2200.0, 950.0), 220.0, 5500.0)),
                "cpu_usage": float(np.clip(np.random.normal(76.0, 14.0), 25.0, 99.0)),
                "memory_usage": float(np.clip(np.random.normal(78.0, 12.0), 35.0, 98.0)),
                "db_latency": float(np.clip(np.random.normal(450.0, 320.0), 15.0, 1800.0)),
                "label": 1,
            }
        else:
            row = {
                "error_rate": float(np.clip(np.random.exponential(0.25), 0.01, 2.5)),
                "latency_p95": float(np.clip(np.random.normal(110.0, 45.0), 30.0, 450.0)),
                "latency_p99": float(np.clip(np.random.normal(210.0, 80.0), 60.0, 750.0)),
                "cpu_usage": float(np.clip(np.random.normal(34.0, 12.0), 10.0, 75.0)),
                "memory_usage": float(np.clip(np.random.normal(46.0, 10.0), 20.0, 76.0)),
                "db_latency": float(np.clip(np.random.normal(18.0, 10.0), 4.0, 90.0)),
                "label": 0,
            }
        if random.random() < 0.04:
            row["label"] = 1 - row["label"]
        telemetry_data.append(row)
    df_telemetry = pd.DataFrame(telemetry_data)

    # 2. Incident Severity dataset with overlapping noise
    severity_data = []
    for _ in range(n_samples):
        tier = random.choice([1, 2, 3])
        err = float(np.random.exponential(scale=3.2))
        impact = float(np.random.uniform(0.1, 40.0))
        sec_flag = 1 if random.random() < 0.15 else 0
        deploy_mins = random.randint(5, 720)

        if tier == 3 and (err > 12.0 or impact > 25.0):
            sev = "P0"
        elif (tier >= 2 and err > 4.0) or (sec_flag == 1 and impact > 10.0):
            sev = "P1"
        elif err > 1.0 or impact > 3.0:
            sev = "P2"
        else:
            sev = "P3"

        if random.random() < 0.06:
            sev = random.choice(["P0", "P1", "P2", "P3"])

        severity_data.append({
            "tier_level": tier,
            "error_rate": err,
            "impacted_users_pct": impact,
            "has_security_flag": sec_flag,
            "recent_deploy_minutes": deploy_mins,
            "severity": sev,
        })
    df_severity = pd.DataFrame(severity_data)

    # 3. Pre-deployment Risk dataset
    deploy_data = []
    for _ in range(n_samples):
        tier = random.choice([1, 2, 3])
        added = int(np.random.exponential(scale=80.0))
        deleted = int(np.random.exponential(scale=30.0))
        files = max(1, int(added / 25.0) + random.randint(1, 4))
        migrations = 1 if (random.random() < 0.20 or added > 200) else 0
        prior_deploys = random.randint(2, 60)
        is_weekend = 1 if random.random() < 0.25 else 0

        prob = 0.06
        if migrations == 1:
            prob += 0.34
        if added > 180 or files > 7:
            prob += 0.24
        if is_weekend == 1:
            prob += 0.15
        if tier == 3:
            prob += 0.10
        if prior_deploys < 5:
            prob += 0.10

        caused_regression = 1 if (random.random() < min(0.90, prob)) else 0
        deploy_data.append({
            "tier_level": tier,
            "lines_added": added,
            "lines_deleted": deleted,
            "files_changed": files,
            "has_migrations": migrations,
            "author_prior_deployments": prior_deploys,
            "is_friday_or_weekend": is_weekend,
            "caused_regression": caused_regression,
        })
    df_deploy = pd.DataFrame(deploy_data)

    return df_telemetry, df_severity, df_deploy

def _expected_calibration_error(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 5) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (y_prob >= bins[i]) & (y_prob <= bins[i + 1] if i == n_bins - 1 else y_prob < bins[i + 1])
        if np.sum(mask) > 0:
            acc = float(np.mean(y_true[mask]))
            conf = float(np.mean(y_prob[mask]))
            ece += (np.sum(mask) / n) * abs(acc - conf)
    return round(float(ece), 4)

def run_ml_training_and_evaluation():
    df_telemetry, df_severity, df_deploy = generate_synthetic_ml_data(seed=42)
    db = SessionLocal()
    metrics_summary = {"data_provenance": "SYNTHETIC_WITH_NOISE (4-6% label noise, held-out 25% test split)"}

    try:
        # A. Anomaly Detector vs simple rule baseline
        df_t_train, df_t_test = train_test_split(df_telemetry, test_size=0.25, random_state=42, stratify=df_telemetry["label"])
        anomaly_detector.train(df_t_train)

        preds = [1 if anomaly_detector.detect(row.to_dict())["is_anomaly"] else 0 for _, row in df_t_test.iterrows()]
        baseline_preds = [1 if (row["error_rate"] > 2.0 or row["latency_p99"] > 800.0) else 0 for _, row in df_t_test.iterrows()]
        y_true_anom = df_t_test["label"].values

        f1_anom = f1_score(y_true_anom, preds, zero_division=0)
        f1_base_anom = f1_score(y_true_anom, baseline_preds, zero_division=0)

        metrics_summary["anomaly_detection"] = {
            "algorithm": "Isolation Forest + Statistical Deviation (Held-out split)",
            "samples": len(df_t_test),
            "precision": round(precision_score(y_true_anom, preds, zero_division=0), 4),
            "recall": round(recall_score(y_true_anom, preds, zero_division=0), 4),
            "f1": round(f1_anom, 4),
            "accuracy": round(accuracy_score(y_true_anom, preds), 4),
            "rule_baseline_f1": round(f1_base_anom, 4),
        }
        db.add(EvaluationRun(
            suite_name="ML_ANOMALY",
            ground_truth_scenario="SYNTHETIC_HELD_OUT_NOISY",
            passed=(f1_anom > 0.70),
            precision=metrics_summary["anomaly_detection"]["precision"],
            recall=metrics_summary["anomaly_detection"]["recall"],
            f1=f1_anom,
            accuracy=metrics_summary["anomaly_detection"]["accuracy"],
            details_json=json.dumps(metrics_summary["anomaly_detection"]),
        ))

        # B. Severity Predictor vs rule baseline
        X_sev = df_severity[["tier_level", "error_rate", "impacted_users_pct", "has_security_flag", "recent_deploy_minutes"]]
        y_sev = df_severity["severity"]
        X_train_s, X_test_s, y_train_s, y_test_s = train_test_split(X_sev, y_sev, test_size=0.25, random_state=42, stratify=y_sev)
        severity_predictor.train(pd.concat([X_train_s, y_train_s], axis=1))
        y_pred_sev = severity_predictor.model.predict(X_test_s)

        # Rule baseline: purely error_rate thresholds
        base_sev = [
            "P0" if r["error_rate"] > 12 else ("P1" if r["error_rate"] > 4 else ("P2" if r["error_rate"] > 1 else "P3"))
            for _, r in X_test_s.iterrows()
        ]
        acc_sev = accuracy_score(y_test_s, y_pred_sev)
        f1_sev = f1_score(y_test_s, y_pred_sev, average="weighted", zero_division=0)

        metrics_summary["severity_prediction"] = {
            "algorithm": "Random Forest Multi-Class Classifier (Held-out split)",
            "test_samples": len(y_test_s),
            "precision": round(precision_score(y_test_s, y_pred_sev, average="weighted", zero_division=0), 4),
            "recall": round(recall_score(y_test_s, y_pred_sev, average="weighted", zero_division=0), 4),
            "f1": round(f1_sev, 4),
            "accuracy": round(acc_sev, 4),
            "rule_baseline_accuracy": round(accuracy_score(y_test_s, base_sev), 4),
            "confusion_matrix": confusion_matrix(y_test_s, y_pred_sev, labels=["P0", "P1", "P2", "P3"]).tolist(),
            "labels": ["P0", "P1", "P2", "P3"],
        }
        db.add(EvaluationRun(
            suite_name="ML_SEVERITY",
            ground_truth_scenario="SYNTHETIC_HELD_OUT_NOISY",
            passed=(acc_sev > 0.75),
            precision=metrics_summary["severity_prediction"]["precision"],
            recall=metrics_summary["severity_prediction"]["recall"],
            f1=f1_sev,
            accuracy=acc_sev,
            details_json=json.dumps(metrics_summary["severity_prediction"]),
        ))

        # C. Deployment Risk Estimator + Probability Calibration + Rule Baseline
        X_dep = df_deploy[["tier_level", "lines_added", "lines_deleted", "files_changed", "has_migrations", "author_prior_deployments", "is_friday_or_weekend"]]
        y_dep = df_deploy["caused_regression"]
        X_train_d, X_test_d, y_train_d, y_test_d = train_test_split(X_dep, y_dep, test_size=0.25, random_state=42, stratify=y_dep)
        deployment_risk_estimator.train(pd.concat([X_train_d, y_train_d], axis=1))
        y_pred_dep = deployment_risk_estimator.model.predict(X_test_d)
        y_prob_dep = deployment_risk_estimator.model.predict_proba(X_test_d)[:, 1]
        base_dep = [1 if (r["has_migrations"] == 1 or r["lines_added"] > 200) else 0 for _, r in X_test_d.iterrows()]

        f1_dep = f1_score(y_test_d, y_pred_dep, zero_division=0)
        brier = brier_score_loss(y_test_d.values, y_prob_dep)
        ece = _expected_calibration_error(y_test_d.values, y_prob_dep)

        metrics_summary["deployment_risk"] = {
            "algorithm": "Gradient Boosting Binary Classifier (Pre-Deployment Only)",
            "test_samples": len(y_test_d),
            "precision": round(precision_score(y_test_d, y_pred_dep, zero_division=0), 4),
            "recall": round(recall_score(y_test_d, y_pred_dep, zero_division=0), 4),
            "f1": round(f1_dep, 4),
            "accuracy": round(accuracy_score(y_test_d, y_pred_dep), 4),
            "brier_score": round(float(brier), 4),
            "expected_calibration_error": ece,
            "rule_baseline_f1": round(f1_score(y_test_d, base_dep, zero_division=0), 4),
            "confusion_matrix": confusion_matrix(y_test_d, y_pred_dep).tolist(),
        }
        db.add(EvaluationRun(
            suite_name="ML_DEPLOY_RISK",
            ground_truth_scenario="SYNTHETIC_HELD_OUT_CALIBRATED",
            passed=(f1_dep > 0.65 and brier < 0.25),
            precision=metrics_summary["deployment_risk"]["precision"],
            recall=metrics_summary["deployment_risk"]["recall"],
            f1=f1_dep,
            accuracy=metrics_summary["deployment_risk"]["accuracy"],
            details_json=json.dumps(metrics_summary["deployment_risk"]),
        ))

        db.commit()
        REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(REPORT_PATH, "w") as f:
            json.dump(metrics_summary, f, indent=2)
    finally:
        db.close()
    return metrics_summary

if __name__ == "__main__":
    print(json.dumps(run_ml_training_and_evaluation(), indent=2))
