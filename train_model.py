#STEP 2: Import libraries
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Face Recognition Model Training Script
"""

import os
import numpy as np
from PIL import Image
from tqdm import tqdm
import torch
from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import LabelEncoder
import joblib  # for saving models

from facenet_pytorch import InceptionResnetV1, MTCNN

# STEP 3: Initialize models
device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
mtcnn = MTCNN(image_size=160, margin=20, keep_all=False, device=device)
facenet = InceptionResnetV1(pretrained='vggface2').eval().to(device)

# STEP 4: Dataset path
DATASET_DIR = 'images'  # Change this to your dataset folder path

# STEP 5: Extract embeddings
X = []
y = []

for student_name in tqdm(os.listdir(DATASET_DIR), desc="Students"):
    student_path = os.path.join(DATASET_DIR, student_name)
    if not os.path.isdir(student_path):
        continue
    for img_name in os.listdir(student_path):
        img_path = os.path.join(student_path, img_name)
        try:
            img = Image.open(img_path).convert('RGB')
            face = mtcnn(img)
            if face is not None:
                face = face.unsqueeze(0).to(device)
                embedding = facenet(face).detach().cpu().numpy()[0]
                X.append(embedding)
                y.append(student_name)
        except Exception as e:
            print(f"Error processing {img_path}: {e}")

X = np.array(X)
y = np.array(y)

print(f"✅ Extracted embeddings for {len(X)} images.")

# STEP 6: Encode labels
le = LabelEncoder()
y_encoded = le.fit_transform(y)

# STEP 7: Train classifier (KNN)
knn = KNeighborsClassifier(n_neighbors=1, metric='euclidean')
knn.fit(X, y_encoded)

# STEP 8: Save models
joblib.dump(knn, "knn_model.pkl")
joblib.dump(le, "label_encoder.pkl")
np.save("face_embeddings.npy", X)
np.save("face_labels.npy", y_encoded)

print("✅ Model training complete. Files saved:")
print("- knn_model.pkl")
print("- label_encoder.pkl")
print("- face_embeddings.npy")
print("- face_labels.npy")
